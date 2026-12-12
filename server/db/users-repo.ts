import type {
  AccountStatus,
  AdminUserRecord,
  AuthProvider,
  UserRecord,
  UserRole,
} from "../../shared/api";
import { execute, isUuid, query, queryOne } from "./postgres";

export interface UserRow {
  id: string;
  email: string;
  full_name: string;
  /** Null for accounts created through Google Sign-In. */
  password_hash: string | null;
  /** Null until the account is linked to Google. */
  google_id: string | null;
  avatar_url: string | null;
  auth_provider: AuthProvider;
  role: UserRole;
  status: AccountStatus;
  email_notifications: boolean;
  created_at: string;
  last_login_at: string | null;
}

/** Strips the password hash — never send a row straight to the client. */
export function toUserRecord(row: UserRow): UserRecord {
  const record: UserRecord = {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    createdAt: row.created_at.slice(0, 10),
    role: row.role,
    authProvider: row.auth_provider,
    hasGoogle: row.google_id !== null,
    hasPassword: row.password_hash !== null,
    emailNotifications: row.email_notifications,
  };

  if (row.avatar_url) record.avatarUrl = row.avatar_url;

  return record;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function findUserByEmail(
  email: string,
): Promise<UserRow | undefined> {
  return queryOne<UserRow>("SELECT * FROM users WHERE email = $1", [
    normalizeEmail(email),
  ]);
}

export async function findUserById(id: string): Promise<UserRow | undefined> {
  if (!isUuid(id)) return undefined;
  return queryOne<UserRow>("SELECT * FROM users WHERE id = $1", [id]);
}

export async function findUserByGoogleId(
  googleId: string,
): Promise<UserRow | undefined> {
  return queryOne<UserRow>("SELECT * FROM users WHERE google_id = $1", [
    googleId,
  ]);
}

export async function insertUser(input: {
  email: string;
  fullName: string;
  passwordHash: string;
  role?: UserRole;
}): Promise<UserRow> {
  const row = await queryOne<UserRow>(
    `INSERT INTO users (email, full_name, password_hash, auth_provider, role)
     VALUES ($1, $2, $3, 'password', $4)
     RETURNING *`,
    [
      normalizeEmail(input.email),
      input.fullName.trim(),
      input.passwordHash,
      input.role ?? "student",
    ],
  );
  return row!;
}

/** Creates an account straight from a verified Google profile — no password is set. */
export async function insertGoogleUser(input: {
  email: string;
  fullName: string;
  googleId: string;
  avatarUrl?: string;
}): Promise<UserRow> {
  const row = await queryOne<UserRow>(
    `INSERT INTO users (email, full_name, google_id, avatar_url, auth_provider)
     VALUES ($1, $2, $3, $4, 'google')
     RETURNING *`,
    [
      normalizeEmail(input.email),
      input.fullName.trim(),
      input.googleId,
      input.avatarUrl ?? null,
    ],
  );
  return row!;
}

/**
 * Attaches a Google identity to an existing account, matched on verified email.
 *
 * auth_provider is left alone — it records how the account was first created,
 * and the user keeps their password, so both sign-in methods work afterwards.
 */
export async function linkGoogleAccount(
  userId: string,
  input: { googleId: string; avatarUrl?: string },
): Promise<UserRow> {
  const row = await queryOne<UserRow>(
    `UPDATE users
     SET google_id = $1, avatar_url = COALESCE($2, avatar_url)
     WHERE id = $3
     RETURNING *`,
    [input.googleId, input.avatarUrl ?? null, userId],
  );
  return row!;
}

/** Updates the fields a student may change about themselves. */
export async function updateProfile(
  userId: string,
  input: { fullName?: string; emailNotifications?: boolean },
): Promise<UserRow> {
  const row = await queryOne<UserRow>(
    `UPDATE users
     SET full_name = COALESCE($1, full_name),
         email_notifications = COALESCE($2, email_notifications)
     WHERE id = $3
     RETURNING *`,
    [input.fullName?.trim() || null, input.emailNotifications ?? null, userId],
  );
  return row!;
}

export async function setPasswordHash(
  userId: string,
  passwordHash: string,
): Promise<void> {
  await execute("UPDATE users SET password_hash = $1 WHERE id = $2", [
    passwordHash,
    userId,
  ]);
}

export async function recordLogin(userId: string): Promise<void> {
  await execute("UPDATE users SET last_login_at = now() WHERE id = $1", [
    userId,
  ]);
}

export async function countUsers(): Promise<number> {
  const row = await queryOne<{ count: number }>(
    "SELECT COUNT(*)::int AS count FROM users",
  );
  return row?.count ?? 0;
}

// ─── Admin ───────────────────────────────────────────────────

export async function setUserRole(
  userId: string,
  role: UserRole,
): Promise<void> {
  await execute("UPDATE users SET role = $1 WHERE id = $2", [role, userId]);
}

export async function setUserStatus(
  userId: string,
  status: AccountStatus,
): Promise<void> {
  await execute("UPDATE users SET status = $1 WHERE id = $2", [status, userId]);
}

/** Deletes the account; its reports and their matches go with it (ON DELETE CASCADE). */
export async function deleteUser(userId: string): Promise<boolean> {
  return (await execute("DELETE FROM users WHERE id = $1", [userId])) > 0;
}

/** Active admins — used to refuse removing the last one. */
export async function countActiveAdmins(): Promise<number> {
  const row = await queryOne<{ count: number }>(
    "SELECT COUNT(*)::int AS count FROM users WHERE role = 'admin' AND status = 'active'",
  );
  return row?.count ?? 0;
}

export interface AdminUserRow extends UserRow {
  report_count: number;
  open_report_count: number;
  resolved_report_count: number;
}

export function toAdminUserRecord(row: AdminUserRow): AdminUserRecord {
  return {
    ...toUserRecord(row),
    status: row.status,
    lastLoginAt: row.last_login_at,
    reportCount: row.report_count,
    openReportCount: row.open_report_count,
    resolvedReportCount: row.resolved_report_count,
  };
}

const SELECT_ADMIN_USER = `
  SELECT u.*,
         COUNT(i.id)::int                                       AS report_count,
         COUNT(i.id) FILTER (WHERE i.status <> 'resolved')::int AS open_report_count,
         COUNT(i.id) FILTER (WHERE i.status = 'resolved')::int  AS resolved_report_count
  FROM users u
  LEFT JOIN items i ON i.reported_by = u.id
`;

export async function findAdminUserById(
  id: string,
): Promise<AdminUserRow | undefined> {
  if (!isUuid(id)) return undefined;
  return queryOne<AdminUserRow>(
    `${SELECT_ADMIN_USER} WHERE u.id = $1 GROUP BY u.id`,
    [id],
  );
}

export async function listUsersForAdmin(params: {
  q?: string;
  role?: UserRole;
  status?: AccountStatus;
  limit: number;
  offset: number;
}): Promise<{ rows: AdminUserRow[]; total: number }> {
  const where: string[] = [];
  const values: unknown[] = [];

  if (params.q) {
    values.push(`%${escapeLike(params.q)}%`);
    where.push(
      `(u.email ILIKE $${values.length} OR u.full_name ILIKE $${values.length})`,
    );
  }
  if (params.role) {
    values.push(params.role);
    where.push(`u.role = $${values.length}`);
  }
  if (params.status) {
    values.push(params.status);
    where.push(`u.status = $${values.length}`);
  }

  const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const totalRow = await queryOne<{ count: number }>(
    `SELECT COUNT(*)::int AS count FROM users u ${clause}`,
    values,
  );

  const rows = await query<AdminUserRow>(
    `${SELECT_ADMIN_USER}
     ${clause}
     GROUP BY u.id
     ORDER BY u.created_at DESC
     LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
    [...values, params.limit, params.offset],
  );

  return { rows, total: totalRow?.count ?? 0 };
}

/** Escapes LIKE wildcards so a search for "50%" matches the text "50%". */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (char) => `\\${char}`);
}
