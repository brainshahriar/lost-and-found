import { OAuth2Client } from "google-auth-library";

/**
 * Verification of Google Identity Services ID tokens.
 *
 * The browser receives a signed JWT from Google and posts it to our API. We
 * verify that signature against Google's rotating public keys before trusting a
 * single field in it — an unverified ID token is just user-supplied text and
 * would let anyone sign in as anybody.
 *
 * Only the Client ID is needed for this flow; there is no client secret.
 */

/**
 * Vite only exposes VITE_-prefixed variables to the browser, so the Client ID
 * lives under VITE_GOOGLE_CLIENT_ID and the server reads the same value. A plain
 * GOOGLE_CLIENT_ID takes precedence if someone prefers to set both.
 */
export function getGoogleClientId(): string | undefined {
  return (
    process.env.GOOGLE_CLIENT_ID ??
    process.env.VITE_GOOGLE_CLIENT_ID ??
    undefined
  );
}

export function isGoogleAuthConfigured(): boolean {
  return Boolean(getGoogleClientId());
}

export interface GoogleProfile {
  googleId: string;
  email: string;
  fullName: string;
  avatarUrl?: string;
}

let client: OAuth2Client | null = null;

function getClient(): OAuth2Client {
  if (!client) client = new OAuth2Client();
  return client;
}

/**
 * Verifies an ID token and returns the profile it asserts.
 * Throws with a user-safe message when the token cannot be trusted.
 */
export async function verifyGoogleCredential(
  credential: string,
): Promise<GoogleProfile> {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new Error("Google Sign-In is not configured on the server");
  }

  // Checks the signature, the issuer, the expiry, and that the token was minted
  // for *our* Client ID — without the audience check, a token issued to any
  // other Google app would be accepted here.
  const ticket = await getClient().verifyIdToken({
    idToken: credential,
    audience: clientId,
  });

  const payload = ticket.getPayload();
  if (!payload) {
    throw new Error("Google did not return a profile for this account");
  }
  if (!payload.email) {
    throw new Error("This Google account has no email address");
  }
  // Google sets this false for unverified addresses; linking on an unverified
  // email would let someone claim an account they do not own.
  if (payload.email_verified === false) {
    throw new Error("Please verify your email address with Google first");
  }

  return {
    googleId: payload.sub,
    email: payload.email.trim().toLowerCase(),
    fullName: payload.name?.trim() || payload.email.split("@")[0],
    avatarUrl: payload.picture ?? undefined,
  };
}
