import { RequestHandler } from "express";
import bcrypt from "bcryptjs";
import {
  AuthResponse,
  ChangePasswordRequest,
  GOOGLE_REQUIRED_MESSAGE,
  GoogleAuthRequest,
  LoginRequest,
  PublicConfig,
  RegisterRequest,
  UpdateProfileRequest,
  isValidEmail,
  requiresGoogleSignIn,
} from "../../shared/api";
import { signAuthToken } from "../auth/jwt";
import { isGoogleAuthConfigured, verifyGoogleCredential } from "../auth/google";
import { checkEmailDomain } from "../lib/email-domain";
import {
  findUserByEmail,
  findUserByGoogleId,
  findUserById,
  insertGoogleUser,
  insertUser,
  linkGoogleAccount,
  normalizeEmail,
  recordLogin,
  setPasswordHash,
  toUserRecord,
  updateProfile,
  type UserRow,
} from "../db/users-repo";
import { SUSPENDED_MESSAGE } from "../middleware/auth";
import { sendServerError } from "../lib/http";
import { isEmailConfigured } from "../lib/email";
import { notify } from "../lib/notifications";

/** Shown in the bell the first time a student signs in. */
async function welcome(row: UserRow): Promise<void> {
  await notify(row.id, {
    type: "welcome",
    title: "Welcome to NSU Lost & Found",
    body:
      "Report something you lost or found and we will check it against every open report. " +
      "You'll be notified here the moment a possible match turns up.",
    link: "/post-item",
  });
}

const MIN_PASSWORD_LENGTH = 6;

/**
 * Issues our own JWT for a user row — the single exit point for every sign-in
 * path — and records the sign-in time shown on the admin dashboard.
 */
async function authResponseFor(row: UserRow): Promise<AuthResponse> {
  await recordLogin(row.id);
  const user = toUserRecord(row);
  return { token: signAuthToken(user), user };
}

export const handleRegister: RequestHandler = async (req, res) => {
  try {
    const body = (req.body ?? {}) as RegisterRequest;
    const email = normalizeEmail(body.email ?? "");
    const password = body.password ?? "";
    const fullName = (body.fullName ?? "").trim();

    if (!email || !password || !fullName) {
      return res
        .status(400)
        .json({ error: "email, password and fullName are required" });
    }
    if (!isValidEmail(email)) {
      return res
        .status(400)
        .json({ error: "Please enter a valid email address" });
    }
    // A Gmail address must come in through Google, which proves ownership of the
    // mailbox. Only enforced when Google Sign-In is actually configured —
    // otherwise this would lock Gmail users out with no way in at all.
    if (isGoogleAuthConfigured() && requiresGoogleSignIn(email)) {
      return res.status(400).json({ error: GOOGLE_REQUIRED_MESSAGE });
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      return res
        .status(400)
        .json({
          error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
        });
    }

    if (await findUserByEmail(email)) {
      return res.status(409).json({ error: "Email is already registered" });
    }

    // Rejects domains that cannot receive mail (typos, invented domains) and
    // throwaway providers. Cannot detect a non-existent mailbox on a real
    // domain — only a verification email can prove that.
    const domainCheck = await checkEmailDomain(email);
    if (!domainCheck.ok) {
      return res.status(400).json({ error: domainCheck.error });
    }

    let row: UserRow;
    try {
      row = await insertUser({
        email,
        fullName,
        passwordHash: await bcrypt.hash(password, 10),
      });
    } catch (error) {
      // Two sign-ups for the same address racing past the check above: the
      // UNIQUE constraint lets exactly one through.
      if ((error as { code?: string }).code === "23505") {
        return res.status(409).json({ error: "Email is already registered" });
      }
      throw error;
    }

    await welcome(row);
    return res.status(201).json(await authResponseFor(row));
  } catch (error) {
    return sendServerError(res, "Failed to register user", error);
  }
};

export const handleLogin: RequestHandler = async (req, res) => {
  try {
    const body = (req.body ?? {}) as LoginRequest;
    const email = normalizeEmail(body.email ?? "");
    const password = body.password ?? "";

    if (!email || !password) {
      return res.status(400).json({ error: "email and password are required" });
    }
    // A malformed address can never match a stored account, so rejecting it here
    // is both clearer for the student and one less pointless bcrypt comparison.
    // It reveals nothing about which accounts exist.
    if (!isValidEmail(email)) {
      return res
        .status(400)
        .json({ error: "Please enter a valid email address" });
    }

    const row = await findUserByEmail(email);

    // A Google-only account has no password to compare against. Saying so is a
    // deliberate exception to the generic error below: without it the student is
    // stuck retrying a password that was never set.
    if (row && row.password_hash === null) {
      return res.status(409).json({
        error: "This account uses Google Sign-In. Please continue with Google.",
      });
    }

    // Same message for an unknown email and a wrong password, so the response
    // cannot be used to discover which accounts exist.
    if (!row || !(await bcrypt.compare(password, row.password_hash!))) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    // Checked only after the password, so a suspension is never revealed to
    // someone who does not know the account's password.
    if (row.status === "suspended") {
      return res.status(403).json({ error: SUSPENDED_MESSAGE });
    }

    return res.status(200).json(await authResponseFor(row));
  } catch (error) {
    return sendServerError(res, "Failed to login", error);
  }
};

/**
 * POST /api/auth/google
 *
 * Exchanges a Google ID token for one of our own JWTs. Three cases:
 *   1. The Google account is already known  → sign in.
 *   2. A password account has the same verified email → link, then sign in.
 *   3. Neither → create a new account with no password.
 *
 * Case 2 is safe because Google has verified ownership of the email address, and
 * verifyGoogleCredential rejects tokens where email_verified is false.
 */
export const handleGoogleAuth: RequestHandler = async (req, res) => {
  try {
    if (!isGoogleAuthConfigured()) {
      return res.status(503).json({
        error:
          "Google Sign-In is not configured. Set VITE_GOOGLE_CLIENT_ID in .env",
      });
    }

    const { credential } = (req.body ?? {}) as GoogleAuthRequest;
    if (!credential) {
      return res.status(400).json({ error: "credential is required" });
    }

    let profile;
    try {
      profile = await verifyGoogleCredential(credential);
    } catch (error) {
      // google-auth-library reports low-level detail ("No pem found for
      // envelope…") that means nothing to a student and hints at internals.
      // Log the real reason, show a plain one.
      console.warn(
        "Google credential rejected:",
        error instanceof Error ? error.message : error,
      );

      // Our own checks in verifyGoogleCredential carry messages worth showing.
      const message = error instanceof Error ? error.message : "";
      const isOurCheck =
        message.startsWith("Please verify") ||
        message.startsWith("This Google account") ||
        message.startsWith("Google Sign-In is not configured");

      return res.status(401).json({
        error: isOurCheck
          ? message
          : "Could not verify your Google sign-in. Please try again.",
      });
    }

    // 1. Returning Google user.
    const byGoogleId = await findUserByGoogleId(profile.googleId);
    if (byGoogleId) {
      if (byGoogleId.status === "suspended") {
        return res.status(403).json({ error: SUSPENDED_MESSAGE });
      }
      return res.status(200).json(await authResponseFor(byGoogleId));
    }

    // 2. Existing password account with the same verified email — link them.
    const byEmail = await findUserByEmail(profile.email);
    if (byEmail) {
      if (byEmail.status === "suspended") {
        return res.status(403).json({ error: SUSPENDED_MESSAGE });
      }
      const linked = await linkGoogleAccount(byEmail.id, {
        googleId: profile.googleId,
        avatarUrl: profile.avatarUrl,
      });
      return res.status(200).json(await authResponseFor(linked));
    }

    // 3. Brand new account.
    const created = await insertGoogleUser({
      email: profile.email,
      fullName: profile.fullName,
      googleId: profile.googleId,
      avatarUrl: profile.avatarUrl,
    });
    await welcome(created);
    return res.status(201).json(await authResponseFor(created));
  } catch (error) {
    return sendServerError(res, "Google Sign-In failed", error);
  }
};

export const handleMe: RequestHandler = async (req, res) => {
  try {
    const userId = req.authUser?.userId;
    if (!userId) {
      return res.status(401).json({ error: "Authentication required" });
    }

    const row = await findUserById(userId);
    if (!row) {
      return res.status(404).json({ error: "User not found" });
    }

    return res.status(200).json({ user: toUserRecord(row) });
  } catch (error) {
    return sendServerError(res, "Failed to load current user", error);
  }
};

// PATCH /api/auth/me — change your display name or email preference
export const handleUpdateProfile: RequestHandler = async (req, res) => {
  try {
    const body = (req.body ?? {}) as UpdateProfileRequest;
    const fullName =
      typeof body.fullName === "string" ? body.fullName.trim() : undefined;

    if (
      fullName !== undefined &&
      (fullName.length < 2 || fullName.length > 80)
    ) {
      return res
        .status(400)
        .json({ error: "Name must be between 2 and 80 characters" });
    }
    if (
      body.emailNotifications !== undefined &&
      typeof body.emailNotifications !== "boolean"
    ) {
      return res
        .status(400)
        .json({ error: "emailNotifications must be true or false" });
    }

    const row = await updateProfile(req.authUser!.userId, {
      fullName,
      emailNotifications: body.emailNotifications,
    });
    return res.status(200).json({ user: toUserRecord(row) });
  } catch (error) {
    return sendServerError(res, "Failed to update profile", error);
  }
};

/**
 * POST /api/auth/password — change your password, or set a first one on a
 * Google-only account (which then gains email + password sign-in too).
 */
export const handleChangePassword: RequestHandler = async (req, res) => {
  try {
    const body = (req.body ?? {}) as ChangePasswordRequest;
    const newPassword = body.newPassword ?? "";
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      return res
        .status(400)
        .json({
          error: `New password must be at least ${MIN_PASSWORD_LENGTH} characters`,
        });
    }

    const row = await findUserById(req.authUser!.userId);
    if (!row) return res.status(404).json({ error: "User not found" });

    if (row.password_hash !== null) {
      const current = body.currentPassword ?? "";
      if (!current || !(await bcrypt.compare(current, row.password_hash))) {
        return res
          .status(400)
          .json({ error: "Your current password is not correct" });
      }
    }

    await setPasswordHash(row.id, await bcrypt.hash(newPassword, 10));
    const updated = (await findUserById(row.id))!;
    return res.status(200).json({ user: toUserRecord(updated) });
  } catch (error) {
    return sendServerError(res, "Failed to change password", error);
  }
};

// GET /api/config — what this server can do, so the client can adapt
export const handleConfig: RequestHandler = (_req, res) => {
  const config: PublicConfig = { emailNotifications: isEmailConfigured() };
  res.status(200).json(config);
};
