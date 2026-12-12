# Seed assets

`photos/<item key>.jpg` — real photographs attached to the sample reports when an
empty database is seeded (see `SEED_ITEMS` in `server/db/seed.ts`). They are sourced
from Wikimedia Commons under free licenses; author, license and source for each one
are listed in `photos/credits.json`.

A sample report without a matching file simply has no photo, so this folder can be
empty. The Dockerfile copies it into the production image.
