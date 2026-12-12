# Seed assets

`photos/<item key>.jpg` — real photographs attached to the sample reports when an
empty database is seeded (see `SEED_ITEMS` in `server/db/seed.ts`). They are sourced
from Wikimedia Commons under free licenses (CC0, public domain, CC BY, CC BY-SA);
author, license and source for each one are in `photos/credits.json` (found items)
and `photos/credits-lost.json` (lost items), and shown on the site at `/credits`.

To add the photos to a database that was seeded before they existed, run
`npm run db:photos` — no reset needed.

A sample report without a matching file simply has no photo, so this folder can be
empty. The Dockerfile copies it into the production image.
