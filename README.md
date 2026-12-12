# NSU Lost & Found

A campus lost-and-found portal for North South University. Students report items
they have lost or found, a scoring algorithm links the two sides automatically,
both students are notified, and confirming a match reveals the contact details
needed to arrange the handover. Admins run the portal from a backend dashboard.

React + Express (Node.js) + PostgreSQL, all TypeScript.

**Live demo:** <https://nsu-lost-found.onrender.com> (free hosting: the first visit
after a quiet spell takes about a minute while the server wakes up). Sample student
login: `demo@northsouth.edu` / `demo1234`.

## Quick start

Requires **Node 22+** and **Docker** (for the local PostgreSQL).

```bash
npm install
cp .env.example .env
npm run db:up        # starts PostgreSQL 17 in Docker
npm run dev          # http://localhost:8080
```

The schema and a month of sample data are created automatically on the first
request.

| Account                | Password    | Role                                                                                         |
| ---------------------- | ----------- | -------------------------------------------------------------------------------------------- |
| `demo@northsouth.edu`  | `demo1234`  | Student (plus 11 more sample students, e.g. `safal@northsouth.edu`, `nabila@northsouth.edu`) |
| `admin@northsouth.edu` | `admin1234` | Admin — open **Admin** from the account menu (not created in production)                     |

## Features

**Students**

- **Report** a lost or found item in eight categories, with up to **4 photos**
- **Share** a report — photo included — to WhatsApp, Facebook or anywhere; shared
  links preview the item's photo and title
- **Automatic matching** — every report is scored against the other side on
  category, title, description, location and date, with readable reasons
- **Notifications** — an in-app bell (and optional email) for new matches,
  decisions, and changes an admin makes to your reports
- **Confirm or reject** a match; confirming closes both reports and reveals the
  other student's email
- **Browse and search** every report publicly; contact details require signing in
- **Edit or delete** your own reports; editing re-runs the matcher
- **Settings** — change your name or password, set a password on a Google
  account, switch email notifications on or off
- Sign in with email + password, or with Google

**Admins** (`/admin`)

- **Overview** — recovery rate, open reports, reports per day, reports by
  category, and match scores by outcome (an evaluation view of the algorithm)
- **Users** — search, promote to admin, suspend (takes effect immediately), delete
- **Reports** — moderate spam, mark items handed in at the desk as recovered, reopen
- **Matches** — override decisions (dispute resolution), re-run the matcher,
  export every match as CSV for analysis
- **Activity log** — every admin change, recorded in the same transaction as the change

## Commands

```bash
npm run dev        # dev server, client + API on port 8080
npm run build      # production build → dist/
npm start          # serve the production build (port 3000)
npm test           # Vitest — unit tests + API tests against PostgreSQL
npm run typecheck  # tsc
npm run db:up      # start local PostgreSQL (Docker)
npm run db:down    # stop it (data is kept)
npm run db:reset   # wipe the database; it re-migrates and re-seeds on next start
```

`npm test` runs the API integration tests against the `lostfound_test` database
when `TEST_DATABASE_URL` is set (it is in `.env.example`); without it they are
skipped.

## Configuration

See [`.env.example`](.env.example) for every variable. The essentials:

| Variable                                          | Purpose                                                 |
| ------------------------------------------------- | ------------------------------------------------------- |
| `DATABASE_URL`                                    | PostgreSQL connection string                            |
| `JWT_SECRET`                                      | Signs session tokens — **set a real one in production** |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD`                  | Creates (or promotes) the first admin                   |
| `VITE_GOOGLE_CLIENT_ID`                           | Enables Google Sign-In; blank disables it               |
| `BREVO_API_KEY` or `RESEND_API_KEY`, `EMAIL_FROM` | Optional email notifications                            |

## Neon (hosted PostgreSQL)

This repo is linked to the Neon project **lost-and-found** (`neon init`):

- `.neon` — which Neon org / project / branch this folder uses (git-ignored)
- `neon.ts` — Neon's project config (no Neon services enabled; the app uses
  plain PostgreSQL through `DATABASE_URL`)
- `.env` — `DATABASE_URL` (pooled, used by the app) and `DATABASE_URL_UNPOOLED`
  were written by `neon init`. The comment above them shows how to switch back to
  the local Docker database.

`npm test` always uses `TEST_DATABASE_URL` (local Docker), never Neon. The demo
admin (`admin@northsouth.edu`) is only ever created on a local database; on Neon,
set `ADMIN_EMAIL` / `ADMIN_PASSWORD` to create your admin account.

## Deployment

Runs for free on **Railway** (app + database) or **Render + Neon**, using the
included `Dockerfile`. See **[DEPLOYMENT.md](DEPLOYMENT.md)** — it also explains
why email goes through an HTTPS API (free hosts block SMTP).

## Viewing the database

```bash
docker compose exec db psql -U lostfound -d lostfound
```

```sql
\dt                                  -- list tables
SELECT title, status FROM items ORDER BY created_at DESC LIMIT 10;
```

Or connect any GUI (pgAdmin, DBeaver, TablePlus, the VS Code PostgreSQL extension)
to `localhost:5432`, database `lostfound`, user and password `lostfound`.

## Project layout

```
client/            React SPA
  pages/           Index · Login · Register · Dashboard · PostItem · ItemDetail
                   Settings · Notifications · admin/ (Overview, Users, Reports, Matches, Activity)
  components/      SiteHeader · NotificationBell · ItemCard · MatchRow · admin/ · ui/
  context/         AuthContext · ItemsContext
server/            Express API
  routes/          auth · items · matches · notifications · admin
  lib/             matching · match-service · notifications · email · photos · http
  db/              postgres (pool + migrations) · *-repo · seed · init
  middleware/      auth (requireAuth / requireAdmin) · rate-limit
shared/            Types and pure helpers used by both sides
seed/photos/       Real photos for the sample reports (credits in credits.json)
```

## Documentation

- **[PROJECT_DOCUMENTATION.md](PROJECT_DOCUMENTATION.md)** — database schema, full
  API reference, the matching algorithm, notifications, security, limitations
- **[DEPLOYMENT.md](DEPLOYMENT.md)** — free hosting, step by step
