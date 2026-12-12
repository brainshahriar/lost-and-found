/**
 * Attaches the real sample photos (seed/photos/<key>.jpg) to the sample reports
 * already in the database — no reset, no restart.
 *
 *   npm run db:photos
 *
 * A sample report is recognised by its exact title and its sample owner's
 * email. Reports that already have photos are left alone, so it is safe to run
 * again (for example after more photos are added to seed/photos/).
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import {
  closePool,
  query,
  queryOne,
  withTransaction,
} from "../server/db/postgres";
import { replaceItemPhotos } from "../server/db/items-repo";
import { SEED_ITEMS, SEED_STUDENT_EMAILS } from "../server/db/seed";

const PHOTOS_DIR =
  process.env.SEED_PHOTOS_DIR ?? path.resolve(process.cwd(), "seed", "photos");

async function main() {
  let attached = 0;
  let alreadyHad = 0;
  let noFile = 0;
  let notInDatabase = 0;

  for (const item of SEED_ITEMS) {
    const file = path.join(PHOTOS_DIR, `${item.key}.jpg`);
    if (!fs.existsSync(file)) {
      noFile++;
      continue;
    }

    const row = await queryOne<{ id: string; photos: number }>(
      `SELECT i.id, (SELECT COUNT(*)::int FROM item_photos p WHERE p.item_id = i.id) AS photos
       FROM items i JOIN users u ON u.id = i.reported_by
       WHERE i.title = $1 AND u.email = $2`,
      [item.title, SEED_STUDENT_EMAILS[item.owner]],
    );
    if (!row) {
      notInDatabase++;
      continue;
    }
    if (row.photos > 0) {
      alreadyHad++;
      continue;
    }

    await withTransaction(() =>
      replaceItemPhotos(row.id, [
        { mime: "image/jpeg", data: fs.readFileSync(file) },
      ]),
    );
    attached++;
    console.log(`📷 ${item.key} → "${item.title}"`);
  }

  const total = await query<{ count: number }>(
    "SELECT COUNT(DISTINCT item_id)::int AS count FROM item_photos",
  );
  console.log(
    `\nAttached ${attached} photo(s). Already had one: ${alreadyHad}. ` +
      `No photo file yet: ${noFile}. Not in this database: ${notInDatabase}. ` +
      `Reports with photos now: ${total[0]?.count ?? 0}.`,
  );
  await closePool();
}

main().catch(async (error) => {
  console.error(`❌ ${error instanceof Error ? error.message : error}`);
  await closePool().catch(() => undefined);
  process.exit(1);
});
