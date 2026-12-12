# Deploying NSU Lost & Found for free

The app is one Docker container (React + Express on Node.js) plus one PostgreSQL
database. Both can run on free plans. This guide covers the two setups that work
best, and what each free plan does and does not give you.

> Free-plan details change often. Everything below was checked against each
> provider's own documentation in **December 2026** — re-check before relying on it.

---

## 1. Which free host?

|                     | **Railway**                                                       | **Render + Neon** (recommended: free with no expiry)                                   |
| ------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| App (Docker)        | ✅ Free plan, builds the `Dockerfile`                             | ✅ Free web service                                                                    |
| PostgreSQL          | ✅ One-click, in the same project (0.5 GB volume)                 | ✅ Neon free plan (Render's own free Postgres is deleted after 30 days — don't use it) |
| Cost                | $0 — includes **$5 of usage credit every month**, no card needed  | $0                                                                                     |
| Limits              | 1 vCPU / 0.5 GB RAM per service, 1 project, 3 services            | 750 instance-hours/month; Neon: 1 GB storage, 100 compute-hours/month                  |
| Sleeping            | Sleeps after ~5–10 min without traffic; wakes on the next request | Spins down after 15 min idle; **first request takes ~1 minute**                        |
| Outbound SMTP email | ❌ Blocked on Free/Trial/Hobby                                    | ❌ Blocked on free web services                                                        |
| HTTPS email APIs    | ✅                                                                | ✅                                                                                     |

**Render + Neon** is the recommended free setup: neither asks for a card, Neon's
free database does not expire, and `render.yaml` in this repo sets the service up
for you. The catch is Render's cold start — the first visit after 15 idle minutes
waits about a minute (fine for a project demo: open the site a minute early).

**Railway** is the simplest to operate — app and database in one project — and it
reads `railway.json` from this repo. New accounts start with a 30-day trial (a
one-time $5 grant), then move to the Free plan's $5/month credit; if a month's
usage ever exceeds it, services stop until the next month.

**No separate frontend host is needed.** The React site is built into the same
Docker image and served by the same server as the API (one URL, one port), which
also lets shared report links show their photo previews. Hosting the frontend
separately (Vercel, Netlify, Cloudflare Pages) would add CORS and proxy setup and
still wait on the backend's cold start, so it gains nothing here.

Not recommended for this project: **Supabase** free databases pause after a week
of inactivity; **Koyeb**'s free instance now requires a paid subscription for new
accounts; **Render's free Postgres** is deleted 30 days after creation.

### Why email needs an API key and not Gmail SMTP

Railway (Free, Trial, Hobby) and Render (free) block outgoing SMTP ports 25, 465
and 587, so a typical "send through Gmail" setup fails silently there. This app
sends email through an **HTTPS API** (port 443), which every host allows:

- **Brevo** — free, 300 emails/day. You only need to verify one sender address.
- **Resend** — free, 3,000 emails/month, but to email anyone other than yourself
  you must verify a domain you own.

Email is optional. **In-app notifications (the bell) always work** — they are rows
in PostgreSQL and need no outside service.

---

## 2. Before you deploy

1. The code is on GitHub (Railway and Render deploy straight from the repo).
2. Generate a JWT secret — keep it private:
   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```
3. Decide the first admin's email and password (`ADMIN_EMAIL`, `ADMIN_PASSWORD`).
   In production there is **no** demo admin; this is how the first admin is made.

### Environment variables

| Variable                              | Required        | Value                                                                                                                                           |
| ------------------------------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                        | ✅              | PostgreSQL connection string                                                                                                                    |
| `JWT_SECRET`                          | ✅              | The long random string from step 2                                                                                                              |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD`      | ✅ first deploy | First admin account (8+ character password). An existing account with that email is promoted instead.                                           |
| `APP_URL`                             | recommended     | Your public URL, e.g. `https://nsu-lost-found.up.railway.app` (used in email links)                                                             |
| `SEED_DEMO_DATA`                      | optional        | `false` to start with an empty database. Default seeds 12 demo students (password `demo1234`) and 38 sample reports — handy for a presentation. |
| `VITE_GOOGLE_CLIENT_ID`               | optional        | Enables Google Sign-In. **Build-time** value — redeploy after changing it.                                                                      |
| `BREVO_API_KEY` _or_ `RESEND_API_KEY` | optional        | Turns on email notifications                                                                                                                    |
| `EMAIL_FROM`                          | with email      | The verified sender address                                                                                                                     |
| `DATABASE_SSL`                        | rarely          | `no-verify` only if your database uses a self-signed certificate                                                                                |

`PORT` is set by the host automatically.

---

## 3. Railway (app + database in one project)

1. Sign in at **railway.com** with GitHub → **New Project** → **Deploy from GitHub
   repo** → choose this repository. Railway finds the `Dockerfile` and
   `railway.json` and starts building.
2. In the same project: **+ Create** → **Database** → **PostgreSQL**.
3. Open the app service → **Variables** and add:
   - `DATABASE_URL` = `${{Postgres.DATABASE_URL}}` (a reference — Railway fills it in
     and uses the private network, so no TLS setting is needed)
   - `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`
   - optional: `VITE_GOOGLE_CLIENT_ID`, `BREVO_API_KEY`, `EMAIL_FROM`, `SEED_DEMO_DATA`
4. App service → **Settings** → **Networking** → **Generate Domain**. Copy it, set
   `APP_URL` to it, and let Railway redeploy.
5. Open **Deployments** → the latest → **Logs**. You should see:
   ```
   🔧 Applied migration 3: notifications_and_photos
   🌱 Seeded 12 students, 38 reports, …
   💾 PostgreSQL ready: postgres.railway.internal:5432/railway
   🚀 NSU Lost & Found running on port …
   ```
6. Visit the domain, sign in as your admin, and open **Admin** in the account menu.

The health check (`/api/health`) only passes once the database answers, so a wrong
`DATABASE_URL` fails the deploy instead of serving errors.

---

## 4. Render (app) + Neon (database)

**Neon (database)**

1. Sign up at **neon.com** → create a project. Put Render in the **same region**
   as the database: this project's Neon database is in **AWS US East (N. Virginia)**,
   so `render.yaml` uses Render's **Virginia** region. (A page makes several
   queries; app and database an ocean apart would add ~230 ms to each one.)
2. **Connect** → copy the connection string. It ends in `?sslmode=require` — keep that.

**Render (app — frontend and API together)**

1. **render.com** → sign in with GitHub → **New** → **Blueprint** → pick this repo.
   Render reads `render.yaml`: a free Docker web service in Virginia, next to the database.
2. Fill in the values it asks for: `DATABASE_URL` (the Neon string), `ADMIN_EMAIL`,
   `ADMIN_PASSWORD`, and `APP_URL` (your `https://<name>.onrender.com` address —
   you can set it after the first deploy). `JWT_SECRET` is generated for you.
   Leave the optional ones blank if you don't need them.
3. **Apply**. The first build takes a few minutes; then open the `.onrender.com` URL.

Without the Blueprint: **New** → **Web Service** → this repo → runtime **Docker**,
instance type **Free**, add the same environment variables, and set **Health Check
Path** to `/api/ping`.

> **Use `/api/ping` for the health check, not `/api/health`.** Render calls the health check
> regularly while the service is up. `/api/health` runs a database query, so Neon's
> compute would never get to sleep and the free 100 compute-hours would run out
> in about two weeks. `/api/ping` never touches the database.

---

## 5. After deploying

**Google Sign-In** — in Google Cloud Console → Credentials → your OAuth client →
**Authorized JavaScript origins**, add your production URL (exact, no trailing
slash). Then set `VITE_GOOGLE_CLIENT_ID` on the host and redeploy, because Vite
bakes it into the browser bundle at build time.

**Email (Brevo)**

1. Create a free account at **brevo.com**.
2. **Senders, domains & dedicated IPs** → **Senders** → add the address you'll send
   from and confirm the code Brevo emails you.
3. **SMTP & API** → **API keys** → generate a key.
4. Set `BREVO_API_KEY`, `EMAIL_FROM` (that verified address) and `APP_URL`, then
   redeploy. The log line changes to `📧 Email notifications: enabled via brevo`.

Students can turn email off in **Settings**. Messages sent "from" a personal Gmail
address through a third-party service may land in spam; a sender on a domain you
own delivers best.

**Backups** — Railway and Neon free plans keep only short-term history. Before a
demo or submission, take your own copy:

```bash
pg_dump "$DATABASE_URL" > backup.sql
```

---

## 6. Running the production image locally

```bash
docker compose --profile app up --build     # app on http://localhost:3000 + Postgres
```

Or build and run the image alone against any database:

```bash
docker build -t nsu-lost-found .
docker run -p 3000:3000 -e DATABASE_URL=postgres://… -e JWT_SECRET=… nsu-lost-found
```

---

## Sources

- Railway Free plan — <https://docs.railway.com/pricing/free-plan>, <https://railway.com/pricing>
- Railway outbound networking (SMTP) — <https://docs.railway.com/networking/outbound-networking>
- Render free tier — <https://render.com/docs/free>
- Render SMTP change — <https://render.com/changelog/free-web-services-will-no-longer-allow-outbound-traffic-to-smtp-ports>
- Neon plans — <https://neon.com/docs/introduction/plans>
- Brevo email API — <https://www.brevo.com/features/email-api/>
