# Presentation Speech — Speaker 2

**Md. Mohaiminul Islam (2013697042)**
Slides 4 – 6 · Target time: **3 min**

> Covers: how the matching works, the CSE499B plan, the timeline, the first step in
> detail, and the closing.
> Take over after Fahia finishes Slide 3.

---

## BRIDGE — stay on Slide 3  *(~45 seconds)*

> **Do:** Take position. Wait a few seconds before clicking forward.

Thank you, Fahia.

Let me explain how that score is calculated.

We compare a lost report against a found report and score the pair out of one hundred, using five weighted criteria. Category is worth thirty points, because both students pick it from the same list. Title is twenty-five, description twenty, location fifteen, date closeness ten. If the total reaches twenty-five, we record a possible match.

One result we are proud of: correct matches scored sixty-six to sixty-nine, wrong pairs only two to ten. A gap of fifty-six points — the system separates them very clearly.

---

## SLIDE 4 — CSE499B Plan  *(~80 seconds)*

> **Do:** Click to Slide 4. Summarise each box in one sentence. Don't read every bullet.

499A proved the idea works. In 499B we will turn this prototype into a service the whole campus can use — six areas of work.

**First, a production database.** SQLite is a single file built for one process, so we will move to hosted PostgreSQL. I will come back to this one at the end.

**Second, deployment.** Right now it runs on our laptop. We will deploy to a cloud host with HTTPS and a domain.

**Third — our main technical goal — AI image matching.** We will add photo upload and use a CNN model to compare images for visual similarity, combined with our text score.

This matters because if two students describe the same bag in different words, we miss the match today. A photograph does not.

**Fourth, smarter text matching.** We compare word overlap now, so "mobile" and "phone" look unrelated. NLP embeddings will fix that.

**Fifth, notifications** — an email the moment a match is found.

**And sixth, an admin role,** and evaluation on a much larger dataset.

---

## SLIDE 5 — Timeline  *(~35 seconds)*

> **Do:** Click to Slide 5. Trace the timeline with your hand, left to right.

This is our nine-week plan. Weeks one and two are the database migration, three and four deployment. Weeks five and six are the biggest part — the image dataset and AI matching. Week seven is NLP text matching, week eight notifications and admin, and week nine large-scale testing and the thesis.

---

## SLIDE 6 — First Step in Detail  *(~35 seconds)*

> **Do:** Click to Slide 6. Point at the five steps, then at the three numbers along the bottom.
> This is your closing slide — finish facing the teacher.

Finally, our first step in detail.

You saw PostgreSQL in the plan — this slide shows how we will actually do it: set up the managed instance, translate the schema keeping every constraint, replace the data layer, move the existing data across, and add connection pooling.

The key point is at the bottom. Our API routes contain no SQL at all — only four files in the whole project touch the database. So the matching algorithm and the interface stay exactly as they are. That makes this a safe migration, not a rewrite.

To conclude — 499A proved the idea works. 499B will make it a real, hosted service that also understands photographs.

Thank you, Sir. We are happy to take any questions.

---

## Delivery notes

| | |
|---|---|
| **Pace** | Slide 4 is the heaviest. One sentence per box — do not rush. |
| **Emphasis** | AI image matching is what the teacher most wants to hear. Give it the most energy. |
| **Callback** | On Slide 4 you say "I will come back to this at the end" — Slide 6 is that callback. |
| **Pause** | After "a gap of fifty-six points", and before "Thank you, Sir." |
| **Honesty** | If asked whether the AI already works: research and dataset collection are done, the model is 499B work. Do not claim it is finished. |
| **Closing** | Look at the teacher, not the screen. |

## Likely questions

**You already have a database — what are you changing?**
SQLite is a real relational database, but it is embedded and built for one process. For campus-wide use with many students writing at once, we need a hosted database, so we are moving to PostgreSQL.

**How will image matching work?**
Each uploaded photo goes through a pre-trained CNN to produce an embedding vector, then we measure the distance between two embeddings. A short distance means the items look alike. We combine it with the text score rather than replacing it.

**Why not use AI from the beginning?**
A new system has no past data to train on, and we wanted a method that can explain its decisions. Now that the base system works and can collect data, AI is the natural next step.

**What is the weakest part of your system?**
The size of the test set — ten reports and three correct pairs is small. That is exactly why large-scale evaluation is in our 499B plan. We also expect that as reports grow, more wrong pairs may pass the threshold, so we may need to raise it.

**What if two students both claim the same item?**
Today the report owner confirms or rejects each suggestion, and confirming closes both reports. A dispute process and an admin role are in our 499B plan.

---

## The two questions the faculty already asked

Learn these two — they came up in the last review.

### 1. How do you stop a false claim — someone taking an item that is not theirs?

Answer in three steps:

**The system never hands over the item.** It only introduces two people. The finder still physically gives the item, so the finder is the final check. A dishonest person gets an email address, not the item.

**Nobody is anonymous.** You need an account to report or claim, and with Google Sign-In the email address is proven real. Every claim has a name attached.

**In 499B we add ownership verification.** The finder deliberately holds back one detail — for example they post "black wallet found near the library" but do not mention the photo inside. When somebody claims it, they must describe something that is not in the post. The real owner knows; the faker does not. The contact email is released only after the finder approves the claim.

> If they push further, add: our database already stores the time every report was created. If a lost report appears *after* the found report was posted, that is a warning sign we can flag automatically.

### 2. How can a cleaner, or someone with no education, report an item?

**Be honest first:** today our form needs typed text, so they cannot use it directly.

**They do not need to.** The cleaner hands the item to the security guard or the lost-and-found office, exactly as they do now, and the staff member posts it. Our portal does not replace the lost-and-found desk — it makes the desk's records instantly searchable by every student. In 499B we add a staff account for the office.

**And we will make the app itself usable by anyone**, through four changes:
- **Photo-only reporting** — just take a picture. This is the same AI image matching already in our plan, so no description is needed.
- **Pick the category by picture**, not by reading words. Our app already shows an icon for each category.
- **Choose the location from a list** of campus places instead of typing it.
- **Bangla language support.**

> One line to finish on: "So the goal is a photo and two taps — no typing at all."
