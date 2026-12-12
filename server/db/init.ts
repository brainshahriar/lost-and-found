import bcrypt from "bcryptjs";
import { isValidEmail } from "../../shared/api";
import { describeDatabase, migrate } from "./postgres";
import { seedDatabase } from "./seed";
import { dispatchPendingEmails } from "../lib/notifications";
import {
  findUserByEmail,
  insertUser,
  normalizeEmail,
  setUserRole,
} from "./users-repo";

/**
 * Makes sure an admin account exists when ADMIN_EMAIL is configured.
 *
 *  - The account exists → it is promoted to admin (its password is untouched).
 *  - It does not exist and ADMIN_PASSWORD is set → it is created as an admin.
 *
 * This is how the first admin is created on a production deployment. Promoting
 * an existing account means a Google-only user can be made admin too.
 */
export async function ensureAdminFromEnv(): Promise<void> {
  const email = normalizeEmail(process.env.ADMIN_EMAIL ?? "");
  if (!email) return;

  if (!isValidEmail(email)) {
    console.warn(
      `⚠️  ADMIN_EMAIL "${email}" is not a valid email address — ignored`,
    );
    return;
  }

  const existing = await findUserByEmail(email);
  if (existing) {
    if (existing.role !== "admin") {
      await setUserRole(existing.id, "admin");
      console.log(`👑 Promoted ${email} to admin (from ADMIN_EMAIL)`);
    }
    return;
  }

  const password = process.env.ADMIN_PASSWORD ?? "";
  if (password.length < 8) {
    console.warn(
      `⚠️  ADMIN_EMAIL is set but no account exists for ${email}. Set ADMIN_PASSWORD ` +
        "(8+ characters) to create it, or register that email first.",
    );
    return;
  }

  await insertUser({
    email,
    fullName: "Administrator",
    passwordHash: await bcrypt.hash(password, 10),
    role: "admin",
  });
  console.log(
    `👑 Created admin account ${email} (from ADMIN_EMAIL / ADMIN_PASSWORD)`,
  );
}

let ready: Promise<void> | null = null;

/**
 * Migrate → seed → ensure admin, once per process. Every caller awaits the same
 * promise. If it fails (database not reachable yet) the promise is dropped so
 * the next request tries again instead of failing forever.
 */
export function initDatabase(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await migrate();
      await seedDatabase();
      await ensureAdminFromEnv();
      console.log(`💾 PostgreSQL ready: ${describeDatabase()}`);
      // Emails still queued from before a restart (or a failed attempt) go out now.
      void dispatchPendingEmails();
    })().catch((error) => {
      ready = null;
      throw error;
    });
  }
  return ready;
}
