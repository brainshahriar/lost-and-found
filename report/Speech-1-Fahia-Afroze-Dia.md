# Presentation Speech — Speaker 1

**Fahia Afroze Dia (2012849042)**
Slides 1 – 3 · Target time: **2 min 40 sec**

> Covers: introduction, the problem, CSE499A results, and the live demo.
> Hand over to Mohaiminul at the end of Slide 3.

---

## SLIDE 1 — Title  *(~40 seconds)*

> **Do:** Stand beside the screen. Don't read the title aloud — they can see it.

Good morning, Sir.

We are Group 3. I am Fahia Afroze Dia, and this is Md. Mohaiminul Islam. Our project is a web-based lost and found management system using automated item matching.

Every week students lose things on campus — ID cards, wallets, phones, keys. Usually somebody finds the item and wants to return it. The problem is that these two people never find each other.

The information is scattered across notice boards and Facebook groups. That only works if the owner and the finder check the same place at the same time. Most of the time they do not, so items that were found are never returned.

Our solution is simple: put every report into one shared database, and let the computer do the searching.

---

## SLIDE 2 — CSE499A Completed Work  *(~60 seconds)*

> **Do:** Click to Slide 2. Point at the week table, then at the result box.

In 499A we planned nine weeks of work, and all nine are complete — from research and design through development, integration and testing.

On the right is what we delivered.

We built a React frontend and an Express backend in TypeScript, with an SQLite database. Students sign in with a password or Google, report an item, and the system automatically finds matches and explains why. We also wrote twenty-seven automated tests, and all of them pass.

Now the important result, at the bottom right.

We tested the algorithm on every possible pair in our database — twenty-five pairs. It found all three correct matches, with zero false alarms.

So about fifty percent of the project is complete.

---

## SLIDE 3 — The Working System  *(~60 seconds)*

> **Do:** Click to Slide 3. Point at the left screenshot, then the right one.
> Say clearly that these are real screenshots, not designs.

This is our running website — these are real screenshots.

On the left is the homepage, with live statistics from our database — reports, still lost, awaiting owner, recovered.

On the right is the most important screen — the automatic matching.

Look at the top match: sixty-nine percent. Below it the system explains why — same category, title similarity forty percent, exact location match at Gate 2, and found within one day of being lost. The student reads these reasons and decides, instead of just trusting a number.

Then they click "This is mine" or "Not a match."

The match below is confirmed — and the other student's email appears, so they can arrange the handover.

That is our privacy rule: anyone can read the reports, but contact details stay hidden until the owner confirms.

Now Mohaiminul will explain our plan for 499B.

---

## Delivery notes

| | |
|---|---|
| **Pace** | Slow down on the numbers — twenty-five pairs, three matches, zero false alarms. |
| **Pause** | After "never find each other", and after "zero false alarms". |
| **Pointing** | Slide 3 is your strongest slide. Point at the 69% badge and at the reason chips. |
| **Live demo** | `http://localhost:8080` · sign in `demo@northsouth.edu` / `demo1234` · go to Dashboard. |
| **Handover** | End clearly, then step aside. |

## Likely questions

**Why SQLite and not MySQL?**
The whole database is one file, so there is no server to install. It let us focus on the matching logic. In 499B we move to hosted PostgreSQL for real multi-user use.

**Is the matching AI?**
Not machine learning. It is a weighted scoring algorithm based on record linkage theory. We chose it because a new system has no past data to learn from, and because it can explain its answers. AI image matching is our 499B work.

**How do you know it works?**
We tested every possible pair, not only the good ones — twenty-five pairs, all three correct matches found, no false alarms.
