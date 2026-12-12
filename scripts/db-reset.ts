/**
 * Development helper: deletes every table in the DATABASE_URL database. The
 * schema and demo data are recreated automatically on the next server start.
 *
 *   npm run db:reset
 *
 * Refuses to run when NODE_ENV=production unless --force is given.
 */
import "dotenv/config";
import { closePool, describeDatabase, query } from "../server/db/postgres";

async function main() {
  const force = process.argv.includes("--force");
  if (process.env.NODE_ENV === "production" && !force) {
    console.error(
      "❌ Refusing to wipe a production database. Pass --force if you really mean it.",
    );
    process.exit(1);
  }

  await query("DROP SCHEMA public CASCADE");
  await query("CREATE SCHEMA public");
  console.log(
    `🧹 Wiped ${describeDatabase()} — it will be migrated and re-seeded on next start`,
  );
  await closePool();
}

main().catch(async (error) => {
  console.error(
    `❌ Reset failed: ${error instanceof Error ? error.message : error}`,
  );
  await closePool().catch(() => undefined);
  process.exit(1);
});
