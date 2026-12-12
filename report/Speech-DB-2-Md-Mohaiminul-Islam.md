# Database Migration Deck — Speaker 2

**Md. Mohaiminul Islam (2013697042)**
Deck: *Database Migration to PostgreSQL* · Slides 4 – 6 · Target: **2 min 50 sec**

> Covers: what changes in the columns, the five migration steps, and why the change is safe.
> Take over after Fahia finishes Slide 3.

---

## SLIDE 4 — Schema Translation  *(~65 seconds)*

> **Do:** Click to Slide 4. Do not read all seven rows — pick out four and point at them.
> Save your energy for the last row; that is the whole argument.

Thank you, Fahia.

This table shows what actually changes inside the columns.

Our record IDs are plain text today; in PostgreSQL they become a real UUID type, smaller and faster to index. Our timestamps become TIMESTAMPTZ, so we can do proper date calculations instead of comparing strings.

The match reasons row is interesting. Today we store them as JSON inside a text field, so the database cannot look inside. In PostgreSQL they become JSONB, so we can actually query them.

And the last row is the real reason for all of this. Instead of one writer locking the whole file, PostgreSQL lets many students write at the same time.

The table and column names do not change at all, so our application reads exactly the same data.

---

## SLIDE 5 — How We Will Carry It Out  *(~60 seconds)*

> **Do:** Click to Slide 5. Count the steps on your fingers as you go — it keeps the pace steady.

Here is how we will do it, in five steps.

**First**, create the database — a managed cloud instance, with the connection details in an environment variable, never in our code.

**Second**, write the new schema — all three tables, with every key, rule, constraint and index recreated.

**Third**, replace the data-access layer — swap the SQLite calls for the PostgreSQL driver inside four files. The function names stay the same, so nothing that calls them needs editing.

**Fourth**, move the existing data across, and confirm the row counts match on both sides.

**Fifth**, add connection pooling, so the server stays fast when many students use it together.

Each step can be tested before we move on.

---

## SLIDE 6 — Why This Is a Safe Change  *(~65 seconds)*

> **Do:** Click to Slide 6. Point at the left list, then the right list, then the four numbers.
> This is your closing slide — finish facing the teacher, not the screen.

Finally, why this is a safe change.

On the left is exactly what changes: four files, all inside our database folder. Everything else stays untouched — our API routes contain no SQL at all, and neither the matching algorithm nor the interface changes.

On the right is how we will prove it worked. All twenty-seven tests must pass again, unedited. The row counts must match. A foreign-key check must report zero orphans. And we re-run the matcher to confirm the same scores as before. We keep the old SQLite file as a backup until every check passes.

So out of forty-one files in our project, four change. That is what makes this a migration and not a rewrite.

Thank you, Sir. We are happy to take any questions.

---

## Delivery notes

| | |
|---|---|
| **Pace** | Slide 4 is a table — do not read it line by line. Four rows is enough. |
| **Emphasis** | The last row of Slide 4, and the number **4** on Slide 6. Those are the two key facts. |
| **Pause** | Before "Thank you, Sir." |
| **Honesty** | Nothing here is built yet. Keep every verb in the future — "we will", not "we have". |
| **Closing** | Look at the teacher. Do not turn back to the screen. |

## Likely questions on your part

**How long will this take?**
It is the first two weeks of our 499B plan. The schema work is quick because the design already exists; most of the time goes on moving the data and re-testing.

**Which PostgreSQL host will you use?**
A managed cloud instance, so backups and availability are handled for us rather than us running a server ourselves.

**What if something breaks during the migration?**
We keep the SQLite file untouched as a backup. If any check fails — tests, row counts or the foreign-key check — we can go back to it immediately.

**Why are only four files changing?**
Because we used a repository pattern. Every SQL statement lives in the database layer, and the rest of the application only calls functions like "find item by id". When we change what is behind those functions, nothing that calls them notices.

**Does the matching algorithm need to change?**
No. It works on data that has already been loaded, and it contains no SQL. That is why re-running it after the migration and getting identical scores is one of our tests.
