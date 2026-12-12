# NSU Lost & Found — Project Documentation

A full-stack campus lost-and-found portal for North South University. Students report
items they have lost or found, a scoring algorithm links the two sides automatically,
both students are notified, and confirming a match reveals the contact details needed
to arrange the handover. Administrators run the portal from a backend dashboard.

**Version:** 4.1 (PostgreSQL · admin dashboard · notifications · photos & sharing)
**Last updated:** 12 December 2026

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Architecture](#2-architecture)
3. [Technology Stack](#3-technology-stack)
4. [Database](#4-database)
5. [Authentication and Roles](#5-authentication-and-roles)
6. [The Matching Algorithm](#6-the-matching-algorithm)
7. [Item and Match Lifecycle](#7-item-and-match-lifecycle)
8. [Notifications](#8-notifications)
9. [Photos](#9-photos)
10. [Admin Dashboard](#10-admin-dashboard)
11. [API Reference](#11-api-reference)
12. [Frontend Pages](#12-frontend-pages)
13. [Setup](#13-setup)
14. [Testing](#14-testing)
15. [Deployment](#15-deployment)
16. [Security](#16-security)
17. [Known Limitations](#17-known-limitations)

---

## 1. Project Overview

### The problem

A campus lost-and-found only works if the person who lost something and the person
who found it can discover each other. A noticeboard fails because the two rarely look
at the same place at the same time.

### The approach

Every report is stored centrally. When a report is filed, the server scores it against
every open report of the opposite type and records any pairing that passes a
threshold, then notifies the students involved. An owner reviews the suggestion;
confirming it closes the case and reveals the other party's email.

### Capabilities

- Email + password registration with strict validation, or Google Sign-In
- Public browsing and search of all reports, with "load more" paging (contact details
  withheld from guests)
- Lost/found reports in eight categories, with up to four photos
- Share a report — photo included — to WhatsApp, Facebook or anywhere, with a link
  preview showing the item
- Automatic match scoring with human-readable reasons
- Confirm / reject workflow; confirming resolves both items, reveals contact details,
  and closes competing suggestions
- In-app notifications, with optional email delivery
- Profile settings: name, password (or a first password for Google accounts), email
  preference
- Admin dashboard: statistics, user / report / match management, dispute override,
  matcher re-run, CSV export, audit log

---

## 2. Architecture

```
┌──────────────────────────────────────────────────────────────┐
│                      Browser (React SPA)                     │
│  Student pages: Index · Login · Register · Dashboard ·       │
│    PostItem · ItemDetail · Settings · Notifications          │
│  Admin pages (lazy-loaded): Overview · Users · Reports ·     │
│    Matches · Activity log                                    │
│  Context: AuthContext (JWT) · ItemsContext (API data)        │
│  localStorage holds ONLY the auth token                      │
└─────────────────────────────┬────────────────────────────────┘
                              │ HTTPS / JSON + Bearer token
┌─────────────────────────────▼────────────────────────────────┐
│                  Express 5 API on Node.js                    │
│  middleware/  requireAuth · requireAdmin · optionalAuth ·    │
│               rateLimit                                      │
│  routes/      auth · items · matches · notifications · admin │
│  lib/         matching (pure) · match-service ·              │
│               notifications · email · photos · http          │
│  db/          postgres (pool, transactions, migrations)      │
│               users / items / matches / notifications /      │
│               admin repositories · seed · init               │
└──────────────┬───────────────────────────────┬───────────────┘
               │ node-postgres connection pool │ HTTPS (port 443)
┌──────────────▼──────────────────┐   ┌────────▼───────────────┐
│ PostgreSQL 14+                  │   │ Brevo / Resend         │
│ users · items · item_photos ·   │   │ (optional email)       │
│ matches · notifications ·       │   └────────────────────────┘
│ admin_actions · schema_migrations│
└─────────────────────────────────┘
```

### Design decisions

**Repository layer.** Route handlers never contain SQL. Each table has a repository
(`server/db/*-repo.ts`) that owns its queries and maps rows to API types. The
contact-detail privacy rule lives in `toItemRecord` and `toMatchRecord`.

**Pure matching logic.** The scoring functions in `server/lib/matching.ts` touch no
database, so they are unit-tested in isolation. `match-service.ts` fetches candidates,
persists results, and applies decisions.

**Implicit transactions.** `withTransaction()` stores its client in Node's
`AsyncLocalStorage`; every repository call made inside it joins the transaction
automatically. Repository functions therefore work the same inside or outside a
transaction, with no client object passed around.

**Lazy database initialisation.** `createServer()` is imported by `vite.config.ts`, so
it runs in every process that loads the config, including the test runner and the
build. The database is therefore prepared on the first API request (or, in
production, before the server starts listening, so a bad `DATABASE_URL` fails the
deploy loudly).

---

## 3. Technology Stack

### Runtime dependencies (7)

| Package               | Purpose                                                 |
| --------------------- | ------------------------------------------------------- |
| `express` 5           | HTTP server and routing                                 |
| `pg` (node-postgres)  | PostgreSQL driver and connection pool                   |
| `bcryptjs`            | Password hashing (10 salt rounds)                       |
| `jsonwebtoken`        | Signing and verifying session JWTs                      |
| `google-auth-library` | Verifying Google ID tokens against Google's public keys |
| `dotenv`              | Loading `.env`                                          |
| `zod`                 | Schema validation utility                               |

Email uses Node's built-in `fetch` against the provider's HTTPS API — no extra package.

### Frontend

React 18 · React Router 6 (SPA) · TypeScript 5.9 · Vite 8 · TailwindCSS 3 · Radix UI
primitives · Lucide icons · Recharts (admin charts only, loaded on demand)

### Tooling

Vitest 4 · `tsc` · Prettier · Docker / Docker Compose

---

## 4. Database

PostgreSQL 14 or newer (`gen_random_uuid()` is built in from 13). Locally it runs as
PostgreSQL 17 in Docker (`docker-compose.yml`).

### Migrations

The schema lives in `server/db/postgres.ts` as an ordered list of migrations. On
start-up, `migrate()` applies every migration not yet recorded in
`schema_migrations`, inside one transaction guarded by a PostgreSQL advisory lock —
two instances starting at once (a rolling deploy) cannot apply the same migration
twice. A shipped migration is never edited; changes are new migrations.

| #   | Name                       | Adds                                                                             |
| --- | -------------------------- | -------------------------------------------------------------------------------- |
| 1   | `initial_schema`           | `users`, `items`, `matches` with every constraint and index                      |
| 2   | `admin_dashboard`          | user `role`, `status`, `last_login_at`; match decision tracking; `admin_actions` |
| 3   | `notifications_and_photos` | `notifications`, `item_photos`, user `email_notifications`                       |

### Column types

| What it stores                    | Type          | Why                                                 |
| --------------------------------- | ------------- | --------------------------------------------------- |
| Record IDs                        | `UUID`        | Validated, compact, safe to generate anywhere       |
| Created / updated / decided times | `TIMESTAMPTZ` | Real date arithmetic, time-zone aware               |
| Date an item was lost or found    | `DATE`        | A calendar day, not an instant                      |
| Match reasons, audit details      | `JSONB`       | Structured, queryable                               |
| Photos                            | `BYTEA`       | Survives redeploys on hosts with no persistent disk |

The driver is configured so `DATE` comes back as `'YYYY-MM-DD'` text (not a shifted
JS `Date`) and `TIMESTAMPTZ` as an ISO-8601 string.

### `users`

| Column                | Type        | Notes                                               |
| --------------------- | ----------- | --------------------------------------------------- |
| `id`                  | UUID PK     |                                                     |
| `email`               | TEXT        | **UNIQUE**, CHECK lowercase                         |
| `full_name`           | TEXT        |                                                     |
| `password_hash`       | TEXT        | Nullable — null for Google-only accounts            |
| `google_id`           | TEXT        | **UNIQUE**, nullable                                |
| `avatar_url`          | TEXT        | Nullable                                            |
| `auth_provider`       | TEXT        | `password` / `google` — how the account was created |
| `role`                | TEXT        | `student` / `admin`                                 |
| `status`              | TEXT        | `active` / `suspended`                              |
| `email_notifications` | BOOLEAN     | Student's email preference                          |
| `last_login_at`       | TIMESTAMPTZ | Nullable                                            |
| `created_at`          | TIMESTAMPTZ |                                                     |

`CHECK (password_hash IS NOT NULL OR google_id IS NOT NULL)` guarantees every account
has a way to sign in.

### `items`

| Column                             | Type        | Notes                                                                       |
| ---------------------------------- | ----------- | --------------------------------------------------------------------------- |
| `id`                               | UUID PK     |                                                                             |
| `type`                             | TEXT        | `lost` / `found`                                                            |
| `status`                           | TEXT        | `lost` / `found` / `resolved`; CHECK `status = type OR status = 'resolved'` |
| `title`, `description`, `location` | TEXT        |                                                                             |
| `category`                         | TEXT        | CHECK generated from the shared category list                               |
| `date`                             | DATE        | When it was lost / found                                                    |
| `contact_email`                    | TEXT        | Reporter's account email                                                    |
| `contact_phone`                    | TEXT        | Optional                                                                    |
| `reported_by`                      | UUID        | FK → `users` ON DELETE CASCADE                                              |
| `created_at`, `updated_at`         | TIMESTAMPTZ |                                                                             |

Indexed on `type`, `status`, `category`, `reported_by`, `created_at DESC`.

### `item_photos`

| Column       | Type        | Notes                                           |
| ------------ | ----------- | ----------------------------------------------- |
| `item_id`    | UUID PK     | FK → `items` ON DELETE CASCADE                  |
| `mime_type`  | TEXT        | `image/jpeg` / `image/png` / `image/webp`       |
| `data`       | BYTEA       | CHECK ≤ 2 MB                                    |
| `updated_at` | TIMESTAMPTZ | Becomes the `?v=` cache-buster in the photo URL |

A separate table keeps image bytes out of every item query; lists only join the
timestamp.

### `matches`

| Column                          | Type        | Notes                                |
| ------------------------------- | ----------- | ------------------------------------ |
| `id`                            | UUID PK     |                                      |
| `lost_item_id`, `found_item_id` | UUID        | FK → `items` ON DELETE CASCADE       |
| `score`                         | INTEGER     | CHECK 0–100                          |
| `reasons`                       | JSONB       | CHECK it is an array                 |
| `status`                        | TEXT        | `pending` / `confirmed` / `rejected` |
| `decided_at`                    | TIMESTAMPTZ | When it was decided                  |
| `decided_by`                    | UUID        | FK → `users` ON DELETE SET NULL      |
| `decision_source`               | TEXT        | `owner` / `admin` / `system`         |
| `created_at`                    | TIMESTAMPTZ |                                      |

`UNIQUE (lost_item_id, found_item_id)` lets the matcher re-run safely;
`CHECK (lost_item_id <> found_item_id)`.

### `notifications`

| Column           | Type        | Notes                                                                                                        |
| ---------------- | ----------- | ------------------------------------------------------------------------------------------------------------ |
| `id`             | UUID PK     |                                                                                                              |
| `user_id`        | UUID        | FK → `users` ON DELETE CASCADE                                                                               |
| `type`           | TEXT        | `welcome`, `match_found`, `match_confirmed`, `match_rejected`, `match_closed`, `report_moderated`, `account` |
| `title`, `body`  | TEXT        |                                                                                                              |
| `link`           | TEXT        | In-app path to open                                                                                          |
| `read_at`        | TIMESTAMPTZ | Null = unread                                                                                                |
| `email_status`   | TEXT        | `pending` / `sent` / `skipped` / `failed` — the email outbox                                                 |
| `email_attempts` | INTEGER     | Up to 3                                                                                                      |
| `created_at`     | TIMESTAMPTZ |                                                                                                              |

Partial indexes serve the unread badge (`WHERE read_at IS NULL`) and the outbox
(`WHERE email_status = 'pending'`).

### `admin_actions` (audit log)

`id`, `admin_id` (FK, SET NULL), `admin_email` (copied, so the record survives the
admin's deletion), `action`, `target_type`, `target_id`, `summary`, `details` JSONB,
`created_at`.

### Concurrency

PostgreSQL's MVCC lets many students write at once. The one place that needs care is
confirming a match: two students may confirm two different suggestions for the same
found item at the same instant. `lockMatchForDecision()` locks both items (in id
order, so lock order is always the same and cannot deadlock) and then the match row,
re-reads the state, and only then decides. Exactly one confirmation succeeds; the
other receives `409`. This is covered by an automated test.

### Sample data

On an empty database, `server/db/seed.ts` replays a month of campus activity in time
order: 12 students join, 38 reports are filed (most with real photos from
`seed/photos/`, credited in `credits.json`), the real matcher creates suggestions,
students confirm or reject them through the real decision code, and every step sends
the real notifications. Each step is then back-dated, so the dashboards and the
notification bells look lived-in. It all runs in one transaction. Turn it off with
`SEED_DEMO_DATA=false`. Outside production a demo admin (`admin@northsouth.edu` /
`admin1234`) is added.

---

## 5. Authentication and Roles

Every sign-in path ends with a JWT signed by this server (7-day expiry), stored in
`localStorage` and sent as `Authorization: Bearer <token>`.

**On every authenticated request** the middleware verifies the token _and_ loads the
account. That is what makes suspension, deletion and role changes take effect
immediately rather than when a 7-day token expires.

| Situation                      | Response                                   |
| ------------------------------ | ------------------------------------------ |
| No / invalid / expired token   | `401`                                      |
| Account deleted                | `401` "This account no longer exists"      |
| Account suspended              | `403` with a message to contact the office |
| Student calling `/api/admin/*` | `403` "Admin access required"              |

### Email + password

Registration checks, in order: all fields present; `isValidEmail()` (shared with the
client form); Gmail addresses must use Google (when Google Sign-In is configured);
password ≥ 6 characters; email not taken (`409`, also enforced by the UNIQUE
constraint against races); the domain can receive mail and is not a throwaway
provider. Login returns one generic error for an unknown email and a wrong password.

### Google Sign-In

The browser receives a Google ID token; `POST /api/auth/google` verifies its
signature, issuer, expiry and audience with `google-auth-library`, then signs the user
in, links an existing account with the same verified email, or creates a new one.

### Roles

`student` (default) and `admin`. The first admin comes from `ADMIN_EMAIL` /
`ADMIN_PASSWORD` on start-up (an existing account is promoted; otherwise one is
created). Admins can promote others. The API refuses to demote, suspend or delete the
last active admin, and an admin cannot remove their own access.

### Rate limiting

Sign-in is limited per account (IP + email: 15 attempts / 15 min) and per IP (300 /
15 min — generous, because a whole campus can share one address). Registration: 30
per IP per hour. Over the limit → `429` with `Retry-After`.

---

## 6. The Matching Algorithm

Pure functions in `server/lib/matching.ts`. A lost item is scored against a found item
on five weighted criteria totalling 100 points.

| Criterion      | Max | Logic                                                         |
| -------------- | --- | ------------------------------------------------------------- |
| Category       | 30  | Exact match only                                              |
| Title          | 25  | Jaccard word similarity                                       |
| Description    | 20  | Jaccard word similarity                                       |
| Location       | 15  | Full points for an exact match, otherwise scaled word overlap |
| Date proximity | 10  | ≤1 day = 10, ≤3 = 7, ≤7 = 4, ≤14 = 2                          |

**Threshold:** 25. Tokenisation lowercases, strips punctuation and drops words of ≤2
characters. Each criterion adds a human-readable reason only when it scored.

Rules around scoring: only the opposite type is a candidate; resolved items are
excluded; a student's own lost and found reports never match each other; the matcher
runs on create **and** edit; the UNIQUE constraint absorbs duplicates.

### Observation from the sample data

Because a category match alone is worth 30 points and the threshold is 25, **any lost
and found pair in the same category becomes a suggestion**, however different they
are. In the sample data, correct pairs score 51–85, while unrelated same-category
pairs score 32–40; the one wrong pair above that is a genuine look-alike (a black
Adidas backpack against a lost black Nike one, 55). The admin dashboard's "Match
scores by outcome" chart shows this separation directly, and the CSV export provides
the data to choose a better threshold for the larger evaluation — around 45 would
remove the unrelated suggestions here without losing a correct one.

---

## 7. Item and Match Lifecycle

```
   Student reports LOST                 Student reports FOUND
          │                                       │
     status: lost                            status: found
          └──────────► matcher scores ◄───────────┘
                       every open pair
                             │
                    score ≥ 25 → match: pending
                    (both owners notified)
                             │
           ┌─────────────────┴──────────────────┐
           ▼                                    ▼
   an owner confirms                     an owner rejects
           │                                    │
   match: confirmed                      match: rejected
   BOTH items: resolved                  items stay open
   counterpart email revealed            other owner notified
   other owner notified
   competing pending suggestions
     → rejected (source: system),
       their other students notified
```

An admin can override any decision. Reversing a confirmation reopens both reports
(unless another confirmed match still holds one closed). An admin can also mark a
report recovered (handed in at the desk) or reopen one.

A resolved report can no longer be edited (`409`).

---

## 8. Notifications

**In-app (always on).** Each notification is a row in `notifications`. The header bell
polls `GET /api/notifications/unread-count` every 30 seconds while the tab is visible
(and immediately when it becomes visible again). Polling was chosen over WebSockets
because it works on every free host, including ones that put idle services to sleep.

| Event                                                      | Who is notified                                                                            |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Account created                                            | The new student (welcome)                                                                  |
| New match                                                  | Both owners, except the student who just filed the report (they see the matches on screen) |
| Owner confirms / rejects                                   | The other owner — on confirm, with the contact email                                       |
| Suggestion closed because the item was recovered elsewhere | The student whose report was _not_ in the confirmed pair                                   |
| Admin overrides a match                                    | Both owners                                                                                |
| Admin resolves / reopens / deletes a report                | Its reporter                                                                               |
| Admin changes role / reactivates an account                | That user                                                                                  |

**Transactional.** Notifications are written on the same transaction as the change
they describe — they commit together or not at all.

**Email (optional) — an outbox.** If a provider is configured, a row is created with
`email_status = 'pending'` (or `skipped` when the student turned email off). After the
HTTP response is sent — when the transaction has certainly committed — the dispatcher
claims pending rows with `FOR UPDATE SKIP LOCKED` (so two instances never send the
same email), sends them through the provider's HTTPS API, and records `sent`, or
retries up to 3 attempts. There is no background timer, so an idle server can sleep on
a free plan; queued emails are also flushed at start-up.

**Why HTTPS and not SMTP:** Railway (Free/Trial/Hobby) and Render (free) block
outbound SMTP ports. Brevo (300/day free) and Resend (3,000/month free) are supported.

---

## 9. Photos and Sharing

### Photos

A report can have **up to four photos** (front, back, details). The first is the
**cover**, shown on cards and in share previews; the form lets the student remove any
photo or promote another to cover.

The browser re-encodes each image as a JPEG of at most 1280 px (`client/lib/photo.ts`),
typically 100–300 KB, and sends it as a data URL. The server (`server/lib/photos.ts`)
checks the declared type, **checks the file's magic bytes match it**, and enforces the
2 MB cap before storing it in `item_photos`.

On edit, the client sends the complete list in order: the id of each photo to keep and
a data URL for each new one. The server deletes what was left out, moves the rest, and
adds the new ones in one transaction; a photo id from another report is refused.
(`item_photos` has a deferred `UNIQUE (item_id, position)`, so two photos can swap
places inside that transaction.)

A photo's bytes never change — an edit stores a new photo with a new id — so
`GET /api/photos/:id` is cached for a year (`immutable`). Responses also carry
`X-Content-Type-Options: nosniff` and a sandboxing Content-Security-Policy.

Photos live in PostgreSQL rather than on disk because free hosts wipe the local
filesystem on every redeploy.

### Sharing

Every report page has a **Share** button:

- **Share…** (phones) opens the system share sheet with the cover photo attached as a
  file, so it lands in WhatsApp, Messenger or Instagram as a real image.
- **WhatsApp**, **Facebook**, **Copy link**, **Download photo** everywhere else.

WhatsApp and Facebook build link previews from Open Graph tags in the page HTML and do
not run JavaScript. In production the server therefore fills the HTML of `/item/:id`
with the report's title, a short description and the absolute URL of its cover photo
(`server/lib/share-meta.ts`) before sending it. Contact details are never included.
Set `APP_URL` so preview links use the public domain.

The sample reports use real photos from Wikimedia Commons (CC0 / public domain / CC BY /
CC BY-SA). Their authors and licenses are listed on the public `/credits` page, as the
BY licenses require.

---

## 10. Admin Dashboard

At `/admin`, for accounts with the admin role. The pages are lazy-loaded, so students
never download the chart library.

| Page             | What it does                                                                                                                                                                                                                                                                                                                                          |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Overview**     | Recovery rate; open lost / found; matches awaiting a decision; users (admins, suspended, Google-linked); new reports in 7 days; average time from lost report to confirmed match. Charts: reports per day (30 days, lost vs found), reports by category, match scores by outcome. Every chart has a table view. Recent admin activity, database size. |
| **Users**        | Search and filter; promote / demote; suspend / reactivate; delete (removes their reports and matches).                                                                                                                                                                                                                                                |
| **Reports**      | Search and filter; mark recovered; reopen; delete (spam).                                                                                                                                                                                                                                                                                             |
| **Matches**      | Filter by status and score; confirm / reject / reset any match; re-run the matcher over every open report; export all matches as CSV (spreadsheet-formula injection neutralised).                                                                                                                                                                     |
| **Activity log** | Every admin change, newest first.                                                                                                                                                                                                                                                                                                                     |

Chart colours were checked with a colour-blindness validator: lost/found uses red /
aqua (matching the cards' red/green), confirmed/rejected uses blue / orange, and
undecided matches are grey.

---

## 11. API Reference

39 endpoints. **Auth:** — none · _opt_ works for guests, more when signed in ·
_req_ signed in · _admin_ admin role.

### General

| Method | Endpoint       | Auth | Description                                                     |
| ------ | -------------- | ---- | --------------------------------------------------------------- |
| GET    | `/api/ping`    | —    | Liveness                                                        |
| GET    | `/api/health`  | —    | `200` only when the database answers (used by Docker / Railway) |
| GET    | `/api/config`  | —    | `{ emailNotifications }`                                        |
| GET    | `/api/credits` | —    | Authors and licenses of the sample photos                       |

### Authentication and profile

| Method | Endpoint             | Auth | Description                                        |
| ------ | -------------------- | ---- | -------------------------------------------------- |
| POST   | `/api/auth/register` | —    | Create an account → `{token, user}` (rate-limited) |
| POST   | `/api/auth/login`    | —    | Sign in → `{token, user}` (rate-limited)           |
| POST   | `/api/auth/google`   | —    | Exchange a Google ID token → `{token, user}`       |
| GET    | `/api/auth/me`       | req  | Current user                                       |
| PATCH  | `/api/auth/me`       | req  | `{fullName?, emailNotifications?}`                 |
| POST   | `/api/auth/password` | req  | `{currentPassword?, newPassword}`                  |

### Notifications

| Method | Endpoint                          | Auth | Description                                   |
| ------ | --------------------------------- | ---- | --------------------------------------------- |
| GET    | `/api/notifications`              | req  | `?page&pageSize` → `{rows, total, unread, …}` |
| GET    | `/api/notifications/unread-count` | req  | `{unread}`                                    |
| POST   | `/api/notifications/:id/read`     | req  | Mark one read (own only)                      |
| POST   | `/api/notifications/read-all`     | req  | Mark all read                                 |

### Items

| Method | Endpoint               | Auth | Description                                                                    |
| ------ | ---------------------- | ---- | ------------------------------------------------------------------------------ |
| GET    | `/api/items`           | opt  | Feed: `q`, `type`, `category`, `status`, `dateFrom`, `dateTo`, `page`, `limit` |
| GET    | `/api/items/stats`     | —    | `{total, lost, found, resolved}`                                               |
| GET    | `/api/items/my`        | req  | Your reports                                                                   |
| GET    | `/api/items/:id`       | opt  | One report                                                                     |
| GET    | `/api/items/:id/photo` | —    | The current cover photo                                                        |
| GET    | `/api/photos/:id`      | —    | One photo (permanent URL, cached for a year)                                   |
| POST   | `/api/items`           | req  | File a report (+ optional `photo`) → `{item, matches}`                         |
| PUT    | `/api/items/:id`       | req  | Edit own report (`photo` / `removePhoto`) → `{item, matches}`                  |
| DELETE | `/api/items/:id`       | req  | Delete own report                                                              |

### Matches

| Method | Endpoint                | Auth | Description                           |
| ------ | ----------------------- | ---- | ------------------------------------- |
| POST   | `/api/matches/run`      | req  | Re-run matching for one of your items |
| GET    | `/api/matches`          | req  | Every match touching your reports     |
| GET    | `/api/matches/item/:id` | req  | Matches for one of your reports       |
| PUT    | `/api/matches/:id`      | req  | `{status: "confirmed" \| "rejected"}` |

### Admin

| Method | Endpoint                        | Auth  | Description                                        |
| ------ | ------------------------------- | ----- | -------------------------------------------------- |
| GET    | `/api/admin/overview`           | admin | Dashboard statistics                               |
| GET    | `/api/admin/users`              | admin | `?q&role&status&page`                              |
| PATCH  | `/api/admin/users/:id`          | admin | `{role?, status?}`                                 |
| DELETE | `/api/admin/users/:id`          | admin | Delete account and its reports                     |
| GET    | `/api/admin/items`              | admin | `?q&type&status&category&page`                     |
| PATCH  | `/api/admin/items/:id`          | admin | `{status: "open" \| "resolved"}`                   |
| DELETE | `/api/admin/items/:id`          | admin | Delete a report                                    |
| GET    | `/api/admin/matches`            | admin | `?status&minScore&page`                            |
| PATCH  | `/api/admin/matches/:id`        | admin | `{status: "pending" \| "confirmed" \| "rejected"}` |
| POST   | `/api/admin/matches/rerun`      | admin | Re-score every open report                         |
| GET    | `/api/admin/matches/export.csv` | admin | All matches as CSV                                 |
| GET    | `/api/admin/activity`           | admin | Audit log, paginated                               |

### Status codes

| Code | Meaning                                                                           |
| ---- | --------------------------------------------------------------------------------- |
| 400  | Validation failure                                                                |
| 401  | Missing/expired token, bad credentials, or deleted account                        |
| 403  | Not the owner, not an admin, or account suspended                                 |
| 404  | No such item, match, user or notification (including malformed ids)               |
| 409  | Conflict — email taken, match already decided, item already recovered, last admin |
| 429  | Too many sign-in attempts                                                         |
| 503  | Database not configured or unreachable; Google Sign-In not configured             |

In production, `500` responses carry only a generic message; the real error is logged
on the server.

### Privacy rules

`contactEmail` / `contactPhone` are omitted for guests. A match's `counterpartEmail`
appears only once that match is confirmed. Admin endpoints see both parties' emails.

---

## 12. Frontend Pages

| Route                                                                         | Page                                                                  | Access  |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------- | ------- |
| `/`                                                                           | Index — hero, live stats, searchable feed with "load more"            | public  |
| `/login`, `/register`                                                         | Sign in / sign up (email or Google)                                   | public  |
| `/dashboard`                                                                  | Profile, personal stats, matches, own reports                         | student |
| `/post-item`, `/post-item/:id`                                                | File / edit a report, with photo                                      | student |
| `/item/:id`                                                                   | Full report, photo gallery, share button, owner controls, its matches | public  |
| `/notifications`                                                              | All notifications, paged                                              | student |
| `/settings`                                                                   | Name, email preference, password                                      | student |
| `/admin`, `/admin/users`, `/admin/items`, `/admin/matches`, `/admin/activity` | Admin dashboard                                                       | admin   |

Shared components: `SiteHeader` (logo, report button, bell, account menu),
`NotificationBell`, `ItemCard`, `MatchRow`, `GoogleSignInButton`, and
`components/admin/AdminUI` (page header, stat tile, pager, confirm dialog, chart card
with table view).

---

## 13. Setup

```bash
npm install
cp .env.example .env
npm run db:up        # PostgreSQL 17 in Docker on localhost:5432
npm run dev          # http://localhost:8080
```

Demo accounts: `demo@northsouth.edu` (and 11 other students) with password `demo1234`;
`admin@northsouth.edu` / `admin1234` (development only).

**Viewing the data:** `docker compose exec db psql -U lostfound -d lostfound`, or any
PostgreSQL GUI pointed at `localhost:5432` (database, user and password `lostfound`).

**Starting over:** `npm run db:reset` — the schema and sample data are recreated on the
next start.

---

## 14. Testing

```bash
npm test
```

| File                             | Covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `server/lib/matching.spec.ts`    | Tokenisation, Jaccard similarity, scoring, threshold, date tiers, the 100-point cap                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `shared/api.spec.ts`             | Email validation, Gmail rule including lookalike domains, category helpers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `client/lib/utils.spec.ts`       | The `cn` class-name helper                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `server/api.integration.spec.ts` | The HTTP API against real PostgreSQL: migrations and seed, date/timestamp formats, case-insensitive search with literal wildcards, privacy of contact details, malformed ids, registration rules, matching and confirmation, **two simultaneous confirmations of the same item**, admin access control, overview statistics, suspension taking effect immediately, last-admin protection, reversing a match, moderation and the audit log, CSV export with formula neutralisation, deleted accounts' tokens, notifications and read state, profile and password changes, photo upload and file-type spoofing, sign-in rate limiting |

The integration tests run when `TEST_DATABASE_URL` points at a database whose name
ends in `_test` (the guard exists because the tests wipe it). `docker compose` creates
`lostfound_test` automatically.

---

## 15. Deployment

See **[DEPLOYMENT.md](DEPLOYMENT.md)**: free hosting on Railway, or Render + Neon,
using the included multi-stage `Dockerfile` and `railway.json`.

---

## 16. Security

- bcrypt password hashing; hashes never leave the repository layer
- JWTs verified on every request, plus a database check of the account's status
- Google ID tokens verified by signature, issuer, expiry and audience
- Role-based access: every `/api/admin/*` route behind `requireAdmin`
- Ownership checks on every student mutation (`403`, not just `404`)
- Uniform login errors; suspension revealed only after a correct password
- Rate limiting on sign-in, registration and password change
- Contact details withheld from guests; counterpart email only after confirmation
- Every SQL statement uses bound parameters; LIKE wildcards in searches are escaped
- Database constraints: `UNIQUE`, `CHECK`, `FOREIGN KEY`, size cap on photos
- Photo uploads verified by magic bytes, served with `nosniff` and a sandbox CSP
- CSV export neutralises spreadsheet formulas
- Production errors are generic; details go to the server log
- Audit log of every admin change, written in the same transaction

**Before a public deployment:** set a strong `JWT_SECRET`, set `ADMIN_EMAIL` /
`ADMIN_PASSWORD`, and keep `.env` out of version control.

---

## 17. Known Limitations

1. **Matching threshold** — a same-category pair always passes (see §6). Raising the
   threshold is a research decision for the evaluation phase.
2. **Text-only matching.** Photos are stored and shown, but not yet compared; image
   similarity (the planned CNN work) is future work. Synonyms ("mobile" / "phone") are
   not recognised.
3. **No mailbox verification** for non-Gmail addresses — only the domain is checked.
4. **No password reset by email** yet; an admin cannot set a student's password either.
5. **Polling, not push** — notifications can take up to 30 seconds to appear.
6. **In-memory rate limits** reset on restart and are per instance.
7. **Single region, no read replicas** — sized for one campus on a free plan.
8. **Photos are public** to anyone with the report link; the upload form warns finders
   not to show ID or card numbers.
