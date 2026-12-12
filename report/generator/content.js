/**
 * Single source of truth for the paper. Both the DOCX and PDF renderers consume
 * this, so the two documents can never drift apart.
 *
 * Block types:
 *   h1     - section heading (roman numeral)
 *   h2     - subsection heading (lettered, italic)
 *   p      - body paragraph (justified, first-line indent)
 *   p0     - body paragraph, no indent (first para after a heading)
 *   table  - { caption, head: [], rows: [[]] }
 *   figure - { caption, lines: [] } monospace block
 */

const TITLE = "A Lost and Found Web Portal with Automatic Item Matching";

const AUTHORS = [
  {
    name: "Md. Mohaiminul Islam",
    id: "ID: 2013697042",
    dept: "Department of Electrical and Computer Engineering",
    org: "North South University",
    city: "Dhaka, Bangladesh",
  },
  {
    name: "Fahia Afroze Dia",
    id: "ID: 2012849042",
    dept: "Department of Electrical and Computer Engineering",
    org: "North South University",
    city: "Dhaka, Bangladesh",
  },
];

const ABSTRACT =
  "Students lose things on campus every day. Notice boards do not work well because " +
  "the owner and the finder rarely check them at the same time. We built a web portal " +
  "where both sides post a report, and the system compares them automatically using " +
  "five weighted criteria. Testing on twenty-five report pairs, it found every real " +
  "match with no false alarms.";

const KEYWORDS =
  "lost and found, item matching, Jaccard similarity, web application, SQLite, record linkage";

const BODY = [
  // ─────────────────────────── I. INTRODUCTION ───────────────────────────
  { type: "h1", text: "Introduction" },
  {
    type: "p0",
    text:
      "Every week students on our campus lose ID cards, wallets, phones, keys and textbooks. " +
      "Usually someone else picks the item up and wants to return it. The problem is that the " +
      "two people never find each other.",
  },
  {
    type: "p",
    text:
      "The normal solution is a notice board or a Facebook group. That only works if the owner " +
      "and the finder both check the same place at around the same time. Most of the time they " +
      "do not, so items that were actually found are never returned.",
  },
  {
    type: "p",
    text:
      "Our idea is simple. If both people post a short report into one shared database, the " +
      "computer can do the searching instead of the students. The system compares every lost " +
      "report against every found report and tells the owner when two reports look like the same " +
      "object. Deciding whether two records describe the same real thing is a known problem called " +
      "record linkage [1].",
  },
  {
    type: "p",
    text:
      "The purpose of this project was to build that portal and to test whether a simple scoring " +
      "method is good enough to find the correct pairs. We also wanted the system to explain its " +
      "answers, so a student can see why two items were matched instead of only seeing a number.",
  },

  {
    type: "p",
    text:
      "This paper covers three things. First, how the scoring works and why we gave each " +
      "field the weight we did. Second, how well it performed when we tested it on the real " +
      "database, including what happens if we change the threshold. Third, how we keep email " +
      "addresses private until the owner agrees to share.",
  },

  // ─────────────────────────── II. RELATED WORK ───────────────────────────
  { type: "h1", text: "Related Work" },
  {
    type: "p0",
    text:
      "Fellegi and Sunter were the first to study record linkage properly [1]. Their main point is " +
      "that different fields are not equally useful, so each field should get its own weight. We use " +
      "that idea directly. Christen's book explains the usual steps: reduce the number of pairs to " +
      "check, compare the fields, add up the scores, then decide [2].",
  },
  {
    type: "p",
    text:
      "To compare two pieces of text there are two common choices. Edit distance counts how many " +
      "letters must change to turn one string into another [3]. The Jaccard coefficient treats the " +
      "text as a set of words and measures how much the two sets overlap [4].",
  },
  {
    type: "p",
    text:
      "We chose Jaccard. Two students describing the same wallet use some of the same words, but not " +
      "in the same order or the same number. Edit distance would give a very low score to \"black " +
      "leather wallet with student ID\" against \"black wallet found near the library\", even though a " +
      "human can see they match. Word overlap handles this much better, and it is a common choice for " +
      "comparing short text. We did not use machine learning, because a new system has no past data to learn " +
      "from and a model that cannot explain itself is harder to trust.",
  },

  {
    type: "p",
    text:
      "Christen also describes a step called blocking, which means cutting down the number of pairs " +
      "before doing the expensive comparison [2]. We do a simple version of this: " +
      "a lost report is only ever compared with found reports, and reports that are already " +
      "returned are skipped. On a small campus database this is enough, and it keeps the code easy " +
      "to follow.",
  },

  // ─────────────────────────── III. METHODOLOGY ───────────────────────────
  { type: "h1", text: "Methodology" },

  { type: "h2", text: "System Design" },
  {
    type: "p0",
    text:
      "The portal is a React single-page application talking to an Express API, both in TypeScript, " +
      "with an SQLite database (Fig. 1). We use SQLite because the whole database is one file, so " +
      "there is no database server to install. The API types are written once in a shared file, so " +
      "if we change the API the compiler complains on both sides instead of the app breaking later.",
  },
  {
    type: "figure",
    caption: "System architecture.",
    lines: [
      "+-------------------------------------------------------+",
      "|            Browser: React single-page app             |",
      "+---------------------------+---------------------------+",
      "                 HTTP requests + login token",
      "+---------------------------v---------------------------+",
      "|                 Express API (TypeScript)              |",
      "|   routes: auth, items, matches                        |",
      "|   matching algorithm  |  one module per table         |",
      "+---------------------------+---------------------------+",
      "+---------------------------v---------------------------+",
      "|   SQLite - one file:  users | items | matches         |",
      "+-------------------------------------------------------+",
    ],
  },
  {
    type: "p",
    text:
      "Our first version stored the reports in the browser using local storage, and we had to throw " +
      "it away. Two students on two different laptops could never see each other's reports, which is " +
      "exactly the problem the project is meant to solve. All report data is now on the server, and " +
      "the browser only keeps the login token.",
  },
  { type: "h2", text: "Database" },
  {
    type: "p0",
    text:
      "We use three tables. The users table stores accounts. The items table stores the reports, each " +
      "linked to the student who posted it. The matches table stores suggested pairs, linked to both " +
      "items. We also let the database check the data for us: the category, type and status columns " +
      "have CHECK rules, so a wrong value cannot be saved even if our code has a bug.",
  },
  {
    type: "p",
    text:
      "One small detail turned out to be important. The matches table has a UNIQUE rule on the pair of " +
      "item IDs, so the database itself refuses to store the same pair twice. This means we can safely " +
      "run the matching again at any time without writing extra code to avoid duplicate suggestions.",
  },
  {
    type: "p",
    text:
      "We also turned off SQLite's write-ahead logging. It keeps recent changes in a separate file, " +
      "which makes the database look empty when you open it in a viewer tool. Since we check the data " +
      "by hand while developing, being able to open the file and see the real rows was more useful to " +
      "us than the small speed benefit.",
  },

  { type: "h2", text: "Login and Privacy" },
  {
    type: "p0",
    text:
      "A student can sign in with an email and password, or with a Google account. Passwords are " +
      "stored as bcrypt hashes, never as plain text. For Google sign-in we use OAuth 2.0 through Google " +
      "Identity Services: we check the token against Google's public keys, and we also check that the " +
      "token was made for our application and not another one.",
  },
  {
    type: "p",
    text:
      "Google sign-in also fixed a validation problem. An address like sdd@gmail.com looks correct and " +
      "gmail.com really does accept mail, so no rule can tell whether the mailbox exists, and Gmail " +
      "will not tell us either. So we block password sign-up for Gmail addresses and ask those users to " +
      "use the Google button, because signing in with Google proves they own the account.",
  },
  {
    type: "p",
    text:
      "Contact details have three levels. A visitor who is not logged in can read reports but sees no " +
      "email. A logged-in student sees the email on a report. The other person's email on a suggested " +
      "match stays hidden until the owner confirms the match, so an email is only shared after the " +
      "owner agrees.",
  },

  { type: "h2", text: "The Matching Algorithm" },
  {
    type: "p0",
    text:
      "This is the main part of the project. We compare one lost report against one found report and " +
      "score the pair out of 100. Before comparing text we split it into words, make everything " +
      "lowercase, remove punctuation, and drop words of two letters or less so that words like \"of\" " +
      "and \"my\" cannot raise the score. Then we apply the Jaccard coefficient to the two word sets " +
      "(Fig. 2).",
  },
  {
    type: "figure",
    caption: "How the score is calculated.",
    lines: [
      "Jaccard(A, B) = (words in both) / (words in either)",
      "",
      "Score = category + title + description + location + date",
      "",
      "  category     30  if the two categories are the same",
      "  title    up to 25  (25 x Jaccard of the titles)",
      "  description up to 20  (20 x Jaccard of descriptions)",
      "  location     15  if same place, else up to 15 by overlap",
      "  date   10 / 7 / 4 / 2  if gap is 1 / 3 / 7 / 14 days",
      "",
      "  Capped at 100. A pair is stored if Score >= 25.",
    ],
  },
  {
    type: "p",
    text:
      "The weights are our own choice, based on how reliable each field is. Category gets the most " +
      "points because both students pick it from the same dropdown, so it is the field they are most " +
      "likely to agree on. Title gets more than description because a title is short and holds the " +
      "important words, while a long description waters down the overlap. Location gets less because " +
      "people write place names differently and an item can move after being lost. Date gets the least " +
      "because it only supports a match, it does not identify the item.",
  },
  {
    type: "p",
    text:
      "The system writes a short reason for every criterion that scored, such as \"Same category\" or " +
      "\"Found within 1 day of being lost\". These reasons are shown in the app so the student can judge " +
      "the suggestion instead of trusting a number.",
  },
  {
    type: "p",
    text:
      "Three rules limit which pairs we score. We only compare a lost report with a found report, we " +
      "skip items already resolved, and we skip a pair if both reports belong to the same account, " +
      "because a student's own lost and found reports are different objects. Section IV-C shows this " +
      "last rule catching a real case. When a match is confirmed, both reports are marked resolved and " +
      "the other email is shown. If it is rejected, both reports stay open. Matching also runs again " +
      "after an edit, because four of the five criteria use fields that can be edited.",
  },

  { type: "h2", text: "What Happens to a Report" },
  {
    type: "p0",
    text:
      "Fig. 3 shows the life of a report. It starts open. The matcher runs and may create a suggestion, " +
      "which waits for the owner to answer. If the owner says it is theirs, both reports are closed and " +
      "the two students get each other's email. If they say it is not a match, both reports stay open " +
      "and can still match something else later.",
  },
  {
    type: "figure",
    caption: "What happens to a report.",
    lines: [
      "  student posts LOST        student posts FOUND",
      "         |                          |",
      "         +------> matcher scores <--+",
      "                  every open pair",
      "                        |",
      "               score >= 25 -> suggestion",
      "                        |",
      "        +---------------+---------------+",
      "        v                               v",
      "   owner confirms                owner rejects",
      "   both closed,                  both stay open,",
      "   emails shared                 keep matching",
    ],
  },

  // ─────────────────────────── IV. RESULTS ───────────────────────────
  { type: "h1", text: "Results" },

  { type: "h2", text: "Accuracy" },
  {
    type: "p0",
    text:
      "We tested using the real database of the working system and the real matching code, not a " +
      "separate copy. The database had 10 reports, 5 lost and 5 found, from 6 accounts, giving 25 " +
      "possible pairs. We read the reports ourselves and marked which pairs are genuinely the same " +
      "object; three of the 25 are real matches. At our threshold of 25 points the system found all " +
      "three and gave no wrong suggestions.",
  },
  {
    type: "table",
    caption: "Results at the threshold we use (score 25 or more).",
    head: ["Measurement", "Value"],
    rows: [
      ["Pairs checked", "25"],
      ["Correct matches found", "3"],
      ["Wrong matches (false alarms)", "0"],
      ["Real matches missed", "0"],
      ["Precision / Recall / F1", "1.000"],
    ],
  },
  {
    type: "table",
    caption: "The three correct matches and why they scored.",
    head: ["Score", "Match and reasons"],
    rows: [
      [
        "69",
        "ID card / ID card at gate 2 — same category, title 40%, description 18%, exact location, within 1 day",
      ],
      [
        "66",
        "Leather wallet / wallet near library — same category, title 22%, description 24%, exact location, within 1 day",
      ],
      [
        "66",
        "iPhone 13 / phone in blue case — same category, title 40%, description 41%, nearby location, within 1 day",
      ],
    ],
  },

  { type: "h2", text: "How Far Apart the Scores Are" },
  {
    type: "p0",
    text:
      "Getting the right answer at one threshold is not strong proof on its own, so we also looked at " +
      "the actual scores. The real matches scored 66 to 69, average 67.0. The wrong pairs scored only " +
      "2 to 10, average 5.4. The gap between the lowest real match and the highest wrong pair is 56 " +
      "points, more than half the whole range.",
  },
  {
    type: "table",
    caption: "Score ranges for real and wrong pairs.",
    head: ["Type of pair", "Count", "Lowest", "Highest", "Average"],
    rows: [
      ["Real match", "3", "66", "69", "67.0"],
      ["Not a match", "16", "2", "10", "5.4"],
      ["Gap between them", "-", "-", "-", "56 points"],
    ],
  },
  {
    type: "p",
    text:
      "Because of that gap, the result does not depend on choosing exactly the right threshold. Every " +
      "threshold from 15 up to 60 gives the same perfect result. Below 15 a weak pair sneaks in and " +
      "precision drops to 0.750. Above 66 the real matches are excluded too and the system finds " +
      "nothing. Our value of 25 sits safely in the middle.",
  },
  {
    type: "table",
    caption: "Testing different thresholds.",
    head: ["Threshold", "Found", "Wrong", "Missed", "Precision", "Recall"],
    rows: [
      ["10", "3", "1", "0", "0.750", "1.000"],
      ["15", "3", "0", "0", "1.000", "1.000"],
      ["25 (we use this)", "3", "0", "0", "1.000", "1.000"],
      ["60", "3", "0", "0", "1.000", "1.000"],
      ["70", "0", "0", "3", "0.000", "0.000"],
    ],
  },

  { type: "h2", text: "The Same-Account Rule" },
  {
    type: "p0",
    text:
      "While testing we found a good example by accident. One account had posted a lost report called " +
      "\"black backpack\" and also a found report called \"backpack\". That pair scores 54, well above our " +
      "threshold and the fourth highest score in the whole test, but the same-account rule correctly " +
      "skipped it. Without the rule the system would have confidently told a student that their own two " +
      "reports match each other.",
  },

  { type: "h2", text: "Does a Better Report Help?" },
  {
    type: "p0",
    text:
      "Because the algorithm reads free text, the result should depend on how carefully the student " +
      "writes the report, so we tested it. First we posted a lazy report titled \"Lost something\" with " +
      "the description \"No idea where it went\" and the category \"other\". It found nothing. Then we " +
      "edited the same report to give the real category, location and details. After the edit it found " +
      "a match scoring 90, the highest we saw in any test.",
  },
  {
    type: "table",
    caption: "The same report before and after adding details.",
    head: ["Report", "Matches found", "Best score"],
    rows: [
      ["Lazy report", "0", "-"],
      ["Same report with real details", "1", "90"],
    ],
  },
  {
    type: "p",
    text:
      "This is why we run the matching again after an edit and not only when a report is first posted. " +
      "It also shows that the most useful thing a student can do to get an item back is to write a " +
      "specific description.",
  },

  { type: "h2", text: "Security and Validation Tests" },
  {
    type: "p0",
    text:
      "We also tested the rules that stop students doing things they should not. Table V shows what the " +
      "API replied in each case. All behaved as intended.",
  },
  {
    type: "table",
    caption: "What the API replies in each test case.",
    head: ["Test", "Reply"],
    rows: [
      ["Edit someone else's report", "403 Forbidden"],
      ["Change data without logging in", "401 Unauthorized"],
      ["Use an ID that does not exist", "404 Not Found"],
      ["Edit a report already resolved", "409 Conflict"],
      ["Answer a match already answered", "409 Conflict"],
      ["Sign up with an email already used", "409 Conflict"],
      ["Future date, wrong category, empty title", "400 Bad Request"],
      ["Badly written email address", "400 Bad Request"],
      ["Fake Google token", "401 Unauthorized"],
      ["Not logged in: contact email", "hidden"],
      ["Logged in: contact email", "shown"],
    ],
  },
  {
    type: "p",
    text:
      "The fake token test is worth explaining. We built a token with all the correct fields inside, but " +
      "signed it with our own key instead of Google's. The system rejected it, which proves it really " +
      "checks the signature and does not just read the contents — the mistake an easy but wrong " +
      "implementation would make. We also wrote 27 automatic tests covering the word splitting, the " +
      "Jaccard formula, each criterion, the date steps and 25 email addresses. All 27 pass.",
  },

  // ─────────────────────────── V. DISCUSSION ───────────────────────────
  { type: "h1", text: "Discussion" },
  {
    type: "p0",
    text:
      "We have to be careful about how we read these numbers. Ten reports and three real pairs is a " +
      "small test, and the reports were written by only a few people. So getting everything right on 25 " +
      "pairs shows that our weights are sensible and that the criteria do not fight each other. It does " +
      "not prove the system will be this accurate for the whole university.",
  },
  {
    type: "p",
    text:
      "The 56-point gap is the more useful result. It tells us the score is separating the pairs because " +
      "they really agree on several fields, not because we happened to pick a lucky threshold. If the " +
      "gap had been small, say five points, then the perfect score would mostly be luck.",
  },
  {
    type: "p",
    text:
      "We can also reason about what will happen when there are more reports. Category agreement alone " +
      "gives 30 points, which is already above our threshold of 25. So as the number of reports in a " +
      "popular category grows, more wrong pairs will pass just from category plus a small date bonus, " +
      "without really matching in the text. This means precision is the thing at risk from growth, not " +
      "recall. Our threshold test showed that anything up to 60 still works, so we have room to raise " +
      "the threshold later. Another option would be to require some agreement in the title or " +
      "description as well, not only a total score.",
  },
  {
    type: "p",
    text:
      "The report-quality test also suggests an improvement to the form, which we have not built yet. " +
      "If writing specific details is the most useful thing a student can do, then the form should ask " +
      "for them: separate boxes for colour, brand and any marks, instead of one empty description box. " +
      "That would raise the word overlap between two reports of the same item without changing the " +
      "algorithm at all.",
  },

  // ─────────────────────────── VI. CONCLUSION ───────────────────────────
  { type: "h1", text: "Conclusion" },
  {
    type: "p0",
    text:
      "We built a working lost and found portal and tested whether a simple weighted score can match " +
      "lost items to found items. On our test data it found all three real matches with no false alarms, " +
      "and the real matches scored 56 points higher than the best wrong pair. Because of that large gap, " +
      "any threshold from 15 to 60 gives the same result, so the system does not depend on the exact " +
      "number we picked. We also learned that the same-account rule prevented a 54-point wrong " +
      "suggestion at no cost, and that a report went from zero matches to a 90-point match after being " +
      "edited with real details.",
  },
  {
    type: "p",
    text:
      "The system still has clear limits. It matches on text only, so there are no photos. There are no " +
      "notifications, so a student has to open the dashboard to see a new match. And we can only prove " +
      "an email address is real on Gmail, because other providers cannot be checked the same way.",
  },
  {
    type: "p",
    text:
      "For future work we would like to test with many more reports, add photos so matching does not " +
      "depend only on words, and send an email when a new match appears so students do not have to keep " +
      "checking the dashboard. Later, once enough matches have been confirmed or rejected, that saved " +
      "data could be used to calculate better weights instead of choosing them by hand.",
  },
];

const REFERENCES = [
  'I. P. Fellegi and A. B. Sunter, "A theory for record linkage," J. Amer. Statist. Assoc., vol. 64, no. 328, pp. 1183–1210, Dec. 1969.',
  "P. Christen, Data Matching: Concepts and Techniques for Record Linkage, Entity Resolution, and Duplicate Detection. Berlin, Germany: Springer, 2012.",
  'V. I. Levenshtein, "Binary codes capable of correcting deletions, insertions, and reversals," Soviet Physics Doklady, vol. 10, no. 8, pp. 707–710, 1966.',
  'P. Jaccard, "Étude comparative de la distribution florale dans une portion des Alpes et des Jura," Bull. Soc. Vaudoise Sci. Nat., vol. 37, pp. 547–579, 1901.',
];

module.exports = { TITLE, AUTHORS, ABSTRACT, KEYWORDS, BODY, REFERENCES };
