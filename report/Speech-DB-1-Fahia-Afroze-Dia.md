# Database Migration Deck — Speaker 1

**Fahia Afroze Dia (2012849042)**
Deck: *Database Migration to PostgreSQL* · Slides 1 – 3 · Target: **2 min 50 sec**

> Covers: introduction, why we are moving away from SQLite, and the database we already have.
> Hand over to Mohaiminul at the end of Slide 3.

---

## SLIDE 1 — Title  *(~30 seconds)*

> **Do:** Stand beside the screen. Do not read the long project name — they can see it.

Good morning, Sir.

We are Group 3 — I am Fahia Afroze Dia, and this is Md. Mohaiminul Islam.

Today we are presenting one part of our 499B plan in detail: moving our database from SQLite to PostgreSQL. I will explain why, and what our current database looks like. Mohaiminul will explain how.

---

## SLIDE 2 — Why Move Away from SQLite?  *(~70 seconds)*

> **Do:** Click to Slide 2. Point at the green card first, then the red one, then the bottom strip.
> Be fair to SQLite — defending your 499A choice sounds stronger than attacking it.

First, why change at all?

On the left is what SQLite gave us in 499A, and it really was the right choice. The whole database is a single file, so there was nothing to install. It is still real SQL — foreign keys, CHECK rules and indexes. That let us spend our time on the matching algorithm instead of server setup.

But on the right is where it stops working.

SQLite is designed for one server process. When one request writes, it locks the whole file, so others wait in a queue. The file also sits on the server's own disk, so a redeploy can wipe it. And there are no managed backups.

So our decision is at the bottom. We keep exactly the same database design, but run it on a hosted PostgreSQL server instead of a local file. SQLite was right for building. PostgreSQL is right for running.

---

## SLIDE 3 — The Database We Are Migrating  *(~70 seconds)*

> **Do:** Click to Slide 3. Point at each table as you name it, then at the line along the bottom.

This is the database we are migrating — three tables we already built in 499A.

The **users** table stores accounts. Email is unique. The password is nullable, because a student who signs in with Google has no password — and a CHECK rule makes sure every account has one or the other.

The **items** table stores every lost and found report — type, status, title, description, category, location and date. Each one links back to the student who posted it, with five indexes so searching stays fast.

The **matches** table stores the suggested pairs. It links to both items, keeps the score and the reasons, and has a UNIQUE rule on the item pair so the same suggestion can never be saved twice.

The important point is at the bottom: every one of these rules is recreated in PostgreSQL. We are changing the engine underneath, not the structure of our data.

Mohaiminul will now explain how.

---

## Delivery notes

| | |
|---|---|
| **Tone** | Slide 2 is a comparison, not a complaint. Say "SQLite was the right choice" clearly. |
| **Pause** | After "where it stops working", and before the handover line. |
| **Pointing** | On Slide 3, physically point at each of the three table cards as you name them. |
| **If asked** | The database is already built and running — this is the design we will move, not a new one. |
| **Handover** | End on "Mohaiminul will now explain how we do that," then step aside. |

## Likely questions on your part

**Is SQLite not a real database?**
It is a real relational database with full SQL, foreign keys and constraints. The limitation is not the SQL — it is that it is an embedded, single-file engine built for one process, not for many users at the same time.

**Why did you not start with PostgreSQL?**
Because it would have slowed us down in 499A. With SQLite there was no server to install, so we could focus on the matching algorithm, which is the actual research part of our project.

**Will you lose the existing data?**
No. We export it, convert it, import it into PostgreSQL, and then check that the row counts match. We also keep the SQLite file as a backup until every check passes.
