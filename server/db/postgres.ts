import { AsyncLocalStorage } from "node:async_hooks";
import pg from "pg";
import { ITEM_CATEGORIES } from "../../shared/api";

/**
 * PostgreSQL persistence layer.
 *
 * A connection pool shared by every request, real UUID / TIMESTAMPTZ / DATE /
 * JSONB column types, and MVCC so many students can write at the same time.
 * Route handlers never write SQL — each table has a repository in this folder.
 *
 * Configuration comes from the environment, never from code:
 *   DATABASE_URL       postgres://user:password@host:5432/dbname   (required)
 *   DATABASE_SSL       "true" = TLS with certificate check,
 *                      "no-verify" = TLS without the check (self-signed hosts)
 *                      unset = whatever the URL's ?sslmode= says
 *   DATABASE_POOL_MAX  maximum open connections (default 10)
 */

const { Pool, types } = pg;

// ─── Type parsing ────────────────────────────────────────────
// node-postgres turns DATE into a JS Date at local midnight, which shifts the
// day in any time zone west of UTC. A lost-on date is a calendar day, not an
// instant, so keep Postgres's own 'YYYY-MM-DD' text.
types.setTypeParser(types.builtins.DATE, (value: string) => value);

// TIMESTAMPTZ → ISO-8601 string, the shape the API and the client expect.
//
// Parsed here from PostgreSQL's own text form ("2026-12-12 07:47:30.981+00")
// rather than by wrapping the driver's parser: `types` is shared by the whole
// process, and the Vite dev server re-runs this module whenever server code
// changes, so a wrapper would end up wrapping itself.
export function timestamptzToIso(value: string): string {
  const match =
    /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.(\d+))?([+-]\d{2})(?::?(\d{2}))?/.exec(
      value,
    );
  if (!match) return value; // 'infinity' and other specials pass through
  const [, day, time, fraction = "", offsetHours, offsetMinutes = "00"] = match;
  const millis = (fraction + "000").slice(0, 3);
  const date = new Date(
    `${day}T${time}.${millis}${offsetHours}:${offsetMinutes}`,
  );
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}
types.setTypeParser(types.builtins.TIMESTAMPTZ, timestamptzToIso);

// ─── Connection pool ─────────────────────────────────────────

export class DatabaseConfigError extends Error {}

let pool: pg.Pool | null = null;

function sslOption(): pg.PoolConfig["ssl"] {
  const mode = process.env.DATABASE_SSL?.trim().toLowerCase();
  if (mode === "true" || mode === "require") return true;
  if (mode === "no-verify") return { rejectUnauthorized: false };
  return undefined;
}

/**
 * node-postgres lets ?sslmode= in the URL override the `ssl` option, so when
 * DATABASE_SSL is set explicitly the URL parameter is removed to let it win.
 */
function connectionStringFor(url: string): string {
  try {
    const parsed = new URL(url);
    if (sslOption()) {
      parsed.searchParams.delete("sslmode");
    } else if (parsed.searchParams.get("sslmode") === "require") {
      // Hosted providers (Neon) hand out ?sslmode=require. node-postgres already
      // treats that as verify-full — encrypted AND certificate-checked — but
      // warns that the meaning will weaken in its next major version. Saying
      // verify-full explicitly keeps the strict check and a quiet log.
      parsed.searchParams.set("sslmode", "verify-full");
    }
    return parsed.toString();
  } catch {
    return url;
  }
}

/**
 * True when DATABASE_URL points at this machine or the docker-compose `db`
 * service. Used to keep demo-only shortcuts (the demo admin with a published
 * password) off hosted databases such as Neon, whatever NODE_ENV says.
 */
export function isLocalDatabase(): boolean {
  try {
    const host = new URL(process.env.DATABASE_URL ?? "").hostname;
    return ["localhost", "127.0.0.1", "::1", "[::1]", "db"].includes(host);
  } catch {
    return false;
  }
}

/** Host and database name only — safe to print; never log the password. */
export function describeDatabase(): string {
  try {
    const url = new URL(process.env.DATABASE_URL ?? "");
    return `${url.hostname}:${url.port || 5432}${url.pathname}`;
  } catch {
    return "(DATABASE_URL not set)";
  }
}

export function getPool(): pg.Pool {
  if (pool) return pool;

  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new DatabaseConfigError(
      "DATABASE_URL is not set. For local development run `docker compose up -d db` " +
        "and copy .env.example to .env.",
    );
  }

  pool = new Pool({
    connectionString: connectionStringFor(url),
    ssl: sslOption(),
    max: Number(process.env.DATABASE_POOL_MAX ?? 10),
    // Close idle connections quickly. Serverless hosts (Neon) bill compute while a
    // connection is open, and Railway's free plan only sleeps an idle service.
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });

  // An idle client losing its connection (database restart, network blip) is
  // reported here. Without a listener Node would crash the whole server.
  pool.on("error", (error) => {
    console.error("PostgreSQL idle client error:", error.message);
  });

  return pool;
}

export async function closePool(): Promise<void> {
  const current = pool;
  pool = null;
  await current?.end();
}

// ─── Queries and transactions ────────────────────────────────

/**
 * The client of the transaction the current async call chain is inside, if any.
 *
 * withTransaction() stores its client here, and query() picks it up. That lets
 * repository functions run unchanged inside or outside a transaction — no client
 * object has to be threaded through every call.
 */
const transactionClient = new AsyncLocalStorage<pg.PoolClient>();

function executor(): pg.Pool | pg.PoolClient {
  return transactionClient.getStore() ?? getPool();
}

/** Runs a parameterised statement ($1, $2, …) and returns every row. */
export async function query<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const result = await executor().query<T>(text, params);
  return result.rows;
}

/** Runs a statement and returns the first row, or undefined. */
export async function queryOne<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params: unknown[] = [],
): Promise<T | undefined> {
  const rows = await query<T>(text, params);
  return rows[0];
}

/** Runs a statement and returns how many rows it affected. */
export async function execute(
  text: string,
  params: unknown[] = [],
): Promise<number> {
  const result = await executor().query(text, params);
  return result.rowCount ?? 0;
}

/**
 * Runs `work` inside one transaction: everything commits together, or — if
 * anything throws — nothing does. A nested call joins the outer transaction.
 */
export async function withTransaction<T>(work: () => Promise<T>): Promise<T> {
  if (transactionClient.getStore()) return work();

  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await transactionClient.run(client, work);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

// ─── Schema migrations ───────────────────────────────────────

interface Migration {
  version: number;
  name: string;
  sql: string;
}

/**
 * The category CHECK is generated from the shared list so the two cannot drift.
 * Migrations are applied once and never re-run, so adding a category later
 * needs a new migration that replaces the items_category_check constraint.
 */
const CATEGORY_VALUES = ITEM_CATEGORIES.map((c) => `'${c.value}'`).join(", ");

/**
 * Applied in order, each exactly once, recorded in schema_migrations.
 * Never edit a migration that has shipped — add a new one.
 */
const MIGRATIONS: Migration[] = [
  {
    // Core schema: accounts, reports and match suggestions, with every rule
    // (PRIMARY KEY, UNIQUE, CHECK, FOREIGN KEY) enforced by the database itself.
    version: 1,
    name: "initial_schema",
    sql: `
      CREATE TABLE users (
        id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        email         TEXT NOT NULL UNIQUE CHECK (email = lower(email)),
        full_name     TEXT NOT NULL,
        password_hash TEXT,
        google_id     TEXT UNIQUE,
        avatar_url    TEXT,
        auth_provider TEXT NOT NULL DEFAULT 'password'
                      CHECK (auth_provider IN ('password', 'google')),
        created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT users_sign_in_method_check
          CHECK (password_hash IS NOT NULL OR google_id IS NOT NULL)
      );

      CREATE TABLE items (
        id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        type          TEXT NOT NULL CHECK (type IN ('lost', 'found')),
        status        TEXT NOT NULL CHECK (status IN ('lost', 'found', 'resolved')),
        title         TEXT NOT NULL,
        description   TEXT NOT NULL,
        category      TEXT NOT NULL CONSTRAINT items_category_check
                      CHECK (category IN (${CATEGORY_VALUES})),
        location      TEXT NOT NULL,
        date          DATE NOT NULL,
        contact_email TEXT NOT NULL,
        contact_phone TEXT,
        reported_by   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        -- An open report's status mirrors its type until a match resolves it.
        CONSTRAINT items_status_matches_type_check
          CHECK (status = type OR status = 'resolved')
      );

      CREATE INDEX idx_items_type        ON items(type);
      CREATE INDEX idx_items_status      ON items(status);
      CREATE INDEX idx_items_category    ON items(category);
      CREATE INDEX idx_items_reported_by ON items(reported_by);
      CREATE INDEX idx_items_created_at  ON items(created_at DESC);

      CREATE TABLE matches (
        id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        lost_item_id  UUID NOT NULL REFERENCES items(id) ON DELETE CASCADE,
        found_item_id UUID NOT NULL REFERENCES items(id) ON DELETE CASCADE,
        score         INTEGER NOT NULL CHECK (score BETWEEN 0 AND 100),
        reasons       JSONB NOT NULL DEFAULT '[]'::jsonb
                      CHECK (jsonb_typeof(reasons) = 'array'),
        status        TEXT NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'confirmed', 'rejected')),
        created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (lost_item_id, found_item_id),
        CHECK (lost_item_id <> found_item_id)
      );

      CREATE INDEX idx_matches_lost  ON matches(lost_item_id);
      CREATE INDEX idx_matches_found ON matches(found_item_id);
    `,
  },
  {
    // CSE499B: admin role, account suspension, decision tracking and an audit log.
    version: 2,
    name: "admin_dashboard",
    sql: `
      ALTER TABLE users
        ADD COLUMN role TEXT NOT NULL DEFAULT 'student'
            CHECK (role IN ('student', 'admin')),
        ADD COLUMN status TEXT NOT NULL DEFAULT 'active'
            CHECK (status IN ('active', 'suspended')),
        ADD COLUMN last_login_at TIMESTAMPTZ;

      CREATE INDEX idx_users_role ON users(role);

      -- Who decided a match, how, and when: lets the dashboard measure
      -- time-to-recovery and tell an owner's decision from an admin override or
      -- a suggestion the system closed because the item was already recovered.
      ALTER TABLE matches
        ADD COLUMN decided_at TIMESTAMPTZ,
        ADD COLUMN decided_by UUID REFERENCES users(id) ON DELETE SET NULL,
        ADD COLUMN decision_source TEXT
            CHECK (decision_source IN ('owner', 'admin', 'system'));

      CREATE INDEX idx_matches_status ON matches(status);

      -- Every admin change is recorded. admin_email is copied in so the record
      -- still reads correctly after the admin's own account is deleted.
      CREATE TABLE admin_actions (
        id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        admin_id    UUID REFERENCES users(id) ON DELETE SET NULL,
        admin_email TEXT NOT NULL,
        action      TEXT NOT NULL,
        target_type TEXT NOT NULL CHECK (target_type IN ('user', 'item', 'match', 'system')),
        target_id   UUID,
        summary     TEXT NOT NULL,
        details     JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE INDEX idx_admin_actions_created_at ON admin_actions(created_at DESC);
    `,
  },
  {
    // Notifications (in-app, plus an optional email copy) and report photos.
    version: 3,
    name: "notifications_and_photos",
    sql: `
      ALTER TABLE users
        ADD COLUMN email_notifications BOOLEAN NOT NULL DEFAULT true;

      -- Every notification is a row, so the bell works on any host. email_status
      -- makes the table its own outbox: rows marked 'pending' are emailed after
      -- the transaction that created them commits, and retried if that fails.
      CREATE TABLE notifications (
        id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type           TEXT NOT NULL CHECK (type IN (
                         'welcome', 'match_found', 'match_confirmed', 'match_rejected',
                         'match_closed', 'report_moderated', 'account')),
        title          TEXT NOT NULL,
        body           TEXT NOT NULL,
        link           TEXT,
        read_at        TIMESTAMPTZ,
        email_status   TEXT NOT NULL DEFAULT 'skipped'
                       CHECK (email_status IN ('pending', 'sent', 'skipped', 'failed')),
        email_attempts INTEGER NOT NULL DEFAULT 0,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE INDEX idx_notifications_user    ON notifications(user_id, created_at DESC);
      CREATE INDEX idx_notifications_unread  ON notifications(user_id) WHERE read_at IS NULL;
      CREATE INDEX idx_notifications_outbox  ON notifications(created_at) WHERE email_status = 'pending';

      -- Photos live in the database, not on disk: free hosts wipe the local
      -- filesystem on every redeploy. A separate table keeps the bytes out of
      -- every item query; the client shrinks images to well under the cap.
      CREATE TABLE item_photos (
        item_id    UUID PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
        mime_type  TEXT NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
        data       BYTEA NOT NULL CHECK (octet_length(data) <= 2097152),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `,
  },
  {
    // Up to four photos per report, so students can show an item from several
    // sides. Each photo gets its own id — and so its own permanent URL — and a
    // position; position 0 is the cover shown on cards and in share previews.
    version: 4,
    name: "multiple_photos",
    sql: `
      ALTER TABLE item_photos DROP CONSTRAINT item_photos_pkey;
      ALTER TABLE item_photos
        ADD COLUMN id       UUID NOT NULL DEFAULT gen_random_uuid(),
        ADD COLUMN position SMALLINT NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 3);
      ALTER TABLE item_photos ADD PRIMARY KEY (id);

      -- Deferred, so photos can be reordered inside one transaction without
      -- two of them briefly sharing a position.
      ALTER TABLE item_photos
        ADD CONSTRAINT item_photos_item_position_key UNIQUE (item_id, position)
        DEFERRABLE INITIALLY DEFERRED;
      CREATE INDEX idx_item_photos_item ON item_photos(item_id);
    `,
  },
];

/** Arbitrary constant: the advisory-lock key that serialises concurrent migrators. */
const MIGRATION_LOCK_KEY = 499_2026;

/**
 * Brings the database up to the latest schema. Safe to call on every boot.
 *
 * The advisory lock means two server instances starting at once (a rolling
 * deploy) cannot both try to apply the same migration.
 */
export async function migrate(): Promise<void> {
  await withTransaction(async () => {
    await query("SELECT pg_advisory_xact_lock($1)", [MIGRATION_LOCK_KEY]);
    await query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version    INTEGER PRIMARY KEY,
        name       TEXT NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);

    const applied = new Set(
      (
        await query<{ version: number }>(
          "SELECT version FROM schema_migrations",
        )
      ).map((row) => row.version),
    );

    for (const migration of MIGRATIONS) {
      if (applied.has(migration.version)) continue;
      // No parameters, so node-postgres uses the simple-query protocol, which
      // accepts several statements in one string.
      await executor().query(migration.sql);
      await query(
        "INSERT INTO schema_migrations (version, name) VALUES ($1, $2)",
        [migration.version, migration.name],
      );
      console.log(
        `🔧 Applied migration ${migration.version}: ${migration.name}`,
      );
    }
  });
}

/** Cheap liveness check used by /api/health. */
export async function pingDatabase(): Promise<boolean> {
  try {
    await query("SELECT 1");
    return true;
  } catch {
    return false;
  }
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Postgres rejects a malformed UUID with an error rather than "no rows". The
 * repositories check first so `/api/items/abc` is a clean 404, not a 500.
 */
export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}
