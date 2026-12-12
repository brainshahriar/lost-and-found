/**
 * Standalone deck: "Database Migration to PostgreSQL".
 *
 * Six slides expanding the single migration slide from the main presentation.
 * No week plan here — this deck is only about the migration itself.
 * Theme and title-block format match the main deck exactly.
 */
const path = require("path");
const PptxGenJS = require("pptxgenjs");

const OUT = process.argv[2] || "db-migration.pptx";

// ── Theme (identical to the main deck) ─────────────────────────────────
const BG = "0B0B12";
const CORAL = "FF6B3D";
const WHITE = "FFFFFF";
const MUTED = "B9B9C8";
const VIOLET = "A855F7";
const MAGENTA = "EC4899";
const GREEN = "22C55E";
const AMBER = "F59E0B";
const BLUE = "38BDF8";
const CARD = "16161F";
const CARD_EDGE = "2A2A38";
const MONO = "Consolas";

const W = 13.333;
const H = 7.5;

const AUTHORS = [
  { name: "Md. Mohaiminul Islam", id: "ID: 2013697042" },
  { name: "Fahia Afroze Dia", id: "ID: 2012849042" },
];

const pptx = new PptxGenJS();
pptx.layout = "LAYOUT_WIDE"; // 13.333 x 7.5in
pptx.author = AUTHORS.map((a) => a.name).join(", ");
pptx.company = "North South University";
pptx.title = "Database Migration to PostgreSQL";

function slide() {
  const s = pptx.addSlide();
  s.background = { color: BG };
  return s;
}

function heading(s, text, sub) {
  s.addText(text, {
    x: 0.55, y: 0.32, w: 12.2, h: 0.6,
    fontSize: 29, bold: true, color: CORAL, fontFace: "Segoe UI",
  });
  if (sub) {
    s.addText(sub, {
      x: 0.57, y: 0.93, w: 12.2, h: 0.34,
      fontSize: 13, color: MUTED, fontFace: "Segoe UI",
    });
  }
}

function card(s, x, y, w, h, edge = CARD_EDGE) {
  s.addShape(pptx.ShapeType.roundRect, {
    x, y, w, h,
    fill: { color: CARD },
    line: { color: edge, width: 1 },
    rectRadius: 0.1,
  });
}

function cardTitle(s, x, y, w, text, color = CORAL, size = 15) {
  s.addText(text, {
    x, y, w, h: 0.34,
    fontSize: size, bold: true, color, fontFace: "Segoe UI",
  });
}

function bullets(s, x, y, w, h, items, size = 11.5, color = WHITE) {
  s.addText(
    items.map((t) => ({
      text: t,
      options: { bullet: { code: "25AA" }, color, fontSize: size },
    })),
    { x, y, w, h, fontFace: "Segoe UI", lineSpacingMultiple: 1.3 }
  );
}

// ═══════════════════ SLIDE 1 — Title ═══════════════════
{
  const s = slide();
  const usable = W - 1.15;

  s.addShape(pptx.ShapeType.rect, {
    x: W - 1.15, y: 0, w: 1.15, h: H,
    fill: { type: "solid", color: MAGENTA, transparency: 55 }, line: { width: 0 },
  });
  s.addShape(pptx.ShapeType.rect, {
    x: W - 0.5, y: 0, w: 0.5, h: H,
    fill: { type: "solid", color: VIOLET, transparency: 35 }, line: { width: 0 },
  });

  s.addText("North South University", {
    x: 0, y: 0.6, w: usable, h: 0.45,
    fontSize: 22, bold: true, color: WHITE, fontFace: "Segoe UI", align: "center",
  });
  s.addText("Department of Electrical and Computer Engineering", {
    x: 0, y: 1.08, w: usable, h: 0.4,
    fontSize: 15, color: MUTED, fontFace: "Segoe UI", align: "center",
  });

  s.addText(
    "Design and Development of a Web-Based Lost and Found Management System Using Automated Item Matching",
    {
      x: 1.2, y: 1.68, w: usable - 2.4, h: 0.6,
      fontSize: 12.5, italic: true, color: MUTED, fontFace: "Segoe UI",
      align: "center", lineSpacingMultiple: 1.15,
    }
  );

  s.addText("Database Migration to PostgreSQL", {
    x: 0, y: 2.55, w: usable, h: 0.85,
    fontSize: 40, bold: true, color: CORAL, fontFace: "Segoe UI", align: "center",
  });

  s.addShape(pptx.ShapeType.rect, {
    x: usable / 2 - 1.1, y: 3.5, w: 2.2, h: 0.045,
    fill: { color: CORAL }, line: { width: 0 },
  });

  s.addText("CSE499B  ·  Technical Plan  ·  Group 3", {
    x: 0, y: 3.75, w: usable, h: 0.4,
    fontSize: 15, bold: true, color: VIOLET, fontFace: "Segoe UI", align: "center",
  });

  s.addText(
    [
      { text: "Submitted To\n", options: { fontSize: 12, color: MUTED, bold: true } },
      { text: "Dr. K. M. A. Salam", options: { fontSize: 14, color: WHITE } },
    ],
    { x: 1.1, y: 5.0, w: 4.2, h: 0.9, fontFace: "Segoe UI", lineSpacingMultiple: 1.3 }
  );

  s.addText(
    [
      { text: "Submitted By\n", options: { fontSize: 12, color: MUTED, bold: true } },
      { text: AUTHORS[0].name + " — " + AUTHORS[0].id.replace("ID: ", "") + "\n", options: { fontSize: 14, color: WHITE } },
      { text: AUTHORS[1].name + " — " + AUTHORS[1].id.replace("ID: ", ""), options: { fontSize: 14, color: WHITE } },
    ],
    { x: 6.2, y: 5.0, w: 5.4, h: 1.1, fontFace: "Segoe UI", lineSpacingMultiple: 1.3 }
  );
}

// ═══════════════════ SLIDE 2 — Why migrate ═══════════════════
{
  const s = slide();
  heading(s, "Why Move Away from SQLite?", "SQLite was the right choice for building. It is not the right choice for running.");

  card(s, 0.55, 1.5, 6.0, 3.6, GREEN);
  cardTitle(s, 0.8, 1.68, 5.5, "What SQLite gave us in 499A", GREEN);
  bullets(s, 0.82, 2.14, 5.5, 2.8, [
    "The whole database is a single file — nothing to install or start",
    "Real SQL: foreign keys, CHECK constraints and indexes",
    "Let us focus on the matching algorithm instead of server setup",
    "Ideal for development and for our demo",
  ]);

  card(s, 6.8, 1.5, 6.0, 3.6, CORAL);
  cardTitle(s, 7.05, 1.68, 5.5, "Where it stops working", CORAL);
  bullets(s, 7.07, 2.14, 5.5, 2.8, [
    "Designed for one server process — not a campus of users at once",
    "A write locks the whole file, so requests queue behind each other",
    "The file sits on the server disk; a redeploy can wipe it",
    "No managed backups, no access from another machine",
  ]);

  card(s, 0.55, 5.3, 12.25, 1.5, VIOLET);
  s.addText("The decision", {
    x: 0.82, y: 5.46, w: 4, h: 0.3,
    fontSize: 14, bold: true, color: CORAL, fontFace: "Segoe UI",
  });
  s.addText(
    "Keep exactly the same database design, but run it on a hosted PostgreSQL server instead of a local file. " +
      "Nothing about how the application works changes — only where the data lives and how many people can use it at once.",
    {
      x: 0.84, y: 5.82, w: 11.7, h: 0.85,
      fontSize: 12.5, color: WHITE, fontFace: "Segoe UI", lineSpacingMultiple: 1.2,
    }
  );
}

// ═══════════════════ SLIDE 3 — Current design ═══════════════════
{
  const s = slide();
  heading(s, "The Database We Are Migrating", "Three tables already built in 499A — this design is kept, not redesigned");

  const tables = [
    {
      name: "users",
      color: CORAL,
      cols: [
        "id — primary key",
        "email — UNIQUE",
        "full_name",
        "password_hash — nullable",
        "google_id — UNIQUE, nullable",
        "auth_provider, created_at",
      ],
      rule: "CHECK: every account must have a password or a Google ID",
    },
    {
      name: "items",
      color: AMBER,
      cols: [
        "id — primary key",
        "type, status — CHECK rules",
        "title, description, category",
        "location, date",
        "contact_email, contact_phone",
        "reported_by → users(id)",
      ],
      rule: "5 indexes for search; deleting a user removes their reports",
    },
    {
      name: "matches",
      color: VIOLET,
      cols: [
        "id — primary key",
        "lost_item_id → items(id)",
        "found_item_id → items(id)",
        "score — 0 to 100",
        "reasons — JSON array",
        "status — pending / confirmed / rejected",
      ],
      rule: "UNIQUE on the item pair stops duplicate suggestions",
    },
  ];

  tables.forEach((t, i) => {
    const x = 0.55 + i * 4.11;
    card(s, x, 1.5, 3.9, 3.95, t.color);
    s.addText(t.name, {
      x: x + 0.25, y: 1.66, w: 3.4, h: 0.36,
      fontSize: 17, bold: true, color: t.color, fontFace: MONO,
    });
    s.addText(
      t.cols.map((c) => ({ text: c, options: { color: WHITE, fontSize: 10.5, breakLine: true } })),
      { x: x + 0.27, y: 2.14, w: 3.45, h: 2.1, fontFace: MONO, lineSpacingMultiple: 1.38 }
    );
    s.addText(t.rule, {
      x: x + 0.27, y: 4.4, w: 3.45, h: 0.85,
      fontSize: 10, italic: true, color: MUTED, fontFace: "Segoe UI", lineSpacingMultiple: 1.18,
    });
  });

  card(s, 0.55, 5.66, 12.25, 1.1);
  s.addText(
    "Every constraint shown above — primary keys, UNIQUE rules, CHECK rules and foreign keys — is recreated in PostgreSQL. " +
      "The migration changes the engine underneath, not the structure of the data.",
    {
      x: 0.84, y: 5.88, w: 11.7, h: 0.7,
      fontSize: 12, color: WHITE, fontFace: "Segoe UI", lineSpacingMultiple: 1.2,
    }
  );
}

// ═══════════════════ SLIDE 4 — Schema translation ═══════════════════
{
  const s = slide();
  heading(s, "Schema Translation: SQLite to PostgreSQL", "What changes in the column types, and what stays exactly the same");

  const rows = [
    [
      { text: "What it stores", options: { bold: true, color: WHITE, fill: { color: "241C33" } } },
      { text: "SQLite today", options: { bold: true, color: WHITE, fill: { color: "241C33" } } },
      { text: "PostgreSQL after", options: { bold: true, color: WHITE, fill: { color: "241C33" } } },
      { text: "Benefit", options: { bold: true, color: WHITE, fill: { color: "241C33" } } },
    ],
    ...[
      ["Record IDs", "TEXT holding a UUID", "UUID native type", "Smaller, validated, faster to index"],
      ["Created / updated time", "TEXT ISO string", "TIMESTAMPTZ", "Real date maths and time zones"],
      ["Date item was lost", "TEXT 'YYYY-MM-DD'", "DATE", "Proper date comparison in SQL"],
      ["Match reasons", "TEXT holding JSON", "JSONB", "Can be queried, not just stored"],
      ["Category / status rules", "CHECK constraint", "CHECK constraint or ENUM", "Same guarantee, kept as is"],
      ["Foreign keys", "Must be enabled per connection", "Always enforced", "Cannot be switched off by mistake"],
      ["Two users writing at once", "One writer locks the file", "MVCC — many writers", "The reason we are migrating"],
    ].map((r) => [
      { text: r[0], options: { color: WHITE } },
      { text: r[1], options: { color: MUTED } },
      { text: r[2], options: { color: BLUE } },
      { text: r[3], options: { color: MUTED } },
    ]),
  ];

  s.addTable(rows, {
    x: 0.55, y: 1.52, w: 12.25,
    colW: [2.75, 3.2, 3.0, 3.3],
    rowH: 0.42,
    fontSize: 11,
    fontFace: "Segoe UI",
    fill: { color: CARD },
    border: { type: "solid", color: CARD_EDGE, pt: 1 },
    valign: "middle",
  });

  s.addText(
    "The table names, the column names and every relationship stay identical — so the application code reads the same data it does today.",
    {
      x: 0.57, y: 5.95, w: 12.2, h: 0.4,
      fontSize: 12, italic: true, color: AMBER, fontFace: "Segoe UI",
    }
  );
}

// ═══════════════════ SLIDE 5 — The plan ═══════════════════
{
  const s = slide();
  heading(s, "How We Will Carry Out the Migration", "Five steps, in order, each one testable before moving on");

  const steps = [
    {
      n: "1", c: CORAL, t: "Create the PostgreSQL database",
      d: "Set up a managed, cloud-hosted instance. Keep the connection string in an environment variable so it is never written into the code.",
    },
    {
      n: "2", c: AMBER, t: "Write the new schema",
      d: "Recreate all three tables with the translated column types, and every primary key, UNIQUE rule, CHECK rule, foreign key and index.",
    },
    {
      n: "3", c: VIOLET, t: "Replace the data-access layer",
      d: "Swap the node:sqlite calls for the PostgreSQL driver inside the four files in server/db. The function names stay the same, so nothing that calls them needs editing.",
    },
    {
      n: "4", c: MAGENTA, t: "Move the existing data",
      d: "Export the current users, items and matches, convert the values to the new types, and import them. Then confirm the row counts match on both sides.",
    },
    {
      n: "5", c: GREEN, t: "Add connection pooling",
      d: "Reuse a pool of open connections instead of opening a new one per request, so the server stays fast when many students use it together.",
    },
  ];

  steps.forEach((st, i) => {
    const y = 1.5 + i * 1.03;
    card(s, 0.55, y, 12.25, 0.92);
    s.addShape(pptx.ShapeType.ellipse, {
      x: 0.82, y: y + 0.26, w: 0.42, h: 0.42,
      fill: { color: st.c }, line: { width: 0 },
    });
    s.addText(st.n, {
      x: 0.82, y: y + 0.285, w: 0.42, h: 0.38,
      fontSize: 14, bold: true, color: BG, align: "center", fontFace: "Segoe UI",
    });
    s.addText(st.t, {
      x: 1.42, y: y + 0.17, w: 3.3, h: 0.32,
      fontSize: 14, bold: true, color: st.c, fontFace: "Segoe UI",
    });
    s.addText(st.d, {
      x: 1.42, y: y + 0.5, w: 11.0, h: 0.34,
      fontSize: 11, color: MUTED, fontFace: "Segoe UI",
    });
  });
}

// ═══════════════════ SLIDE 6 — Low risk + verification ═══════════════════
{
  const s = slide();
  heading(s, "Why This Is a Safe Change", "The application was built so the database could be replaced without touching it");

  // Left: what changes vs what does not
  card(s, 0.55, 1.5, 6.0, 3.5);
  cardTitle(s, 0.8, 1.66, 5.5, "Only the data layer changes");
  s.addText(
    [
      { text: "CHANGES  (4 files)\n", options: { fontSize: 10, bold: true, color: CORAL } },
      { text: "server/db/sqlite.ts  →  postgres.ts\nserver/db/users-repo.ts\nserver/db/items-repo.ts\nserver/db/matches-repo.ts\n\n", options: { fontSize: 11, color: WHITE } },
      { text: "UNCHANGED\n", options: { fontSize: 10, bold: true, color: GREEN } },
      { text: "server/routes/   — contains no SQL at all\nserver/lib/matching.ts  — the algorithm\nclient/   — the entire user interface", options: { fontSize: 11, color: MUTED } },
    ],
    { x: 0.84, y: 2.1, w: 5.5, h: 2.7, fontFace: MONO, lineSpacingMultiple: 1.25 }
  );

  // Right: verification checklist
  card(s, 6.8, 1.5, 6.0, 3.5, GREEN);
  cardTitle(s, 7.05, 1.66, 5.5, "How we will prove it worked", GREEN);
  bullets(s, 7.07, 2.12, 5.5, 2.7, [
    "All 27 automated tests must pass again, unchanged",
    "Row counts in users, items and matches must match exactly",
    "A foreign-key integrity check must report zero orphans",
    "Re-run the matcher and confirm the same scores as before",
    "Keep the SQLite file as a backup until all checks pass",
  ], 11.5);

  // Bottom metric strip
  card(s, 0.55, 5.2, 12.25, 1.6, VIOLET);
  const facts = [
    ["0", "SQL statements in\nour route handlers", GREEN],
    ["4", "files out of 41 that\ntouch the database", WHITE],
    ["3", "tables, migrated\nwith all constraints", BLUE],
    ["27", "tests that must\nstill pass afterwards", AMBER],
  ];
  facts.forEach(([v, l, c], i) => {
    const x = 0.95 + i * 3.05;
    s.addText(v, {
      x, y: 5.52, w: 1.0, h: 0.55,
      fontSize: 30, bold: true, color: c, fontFace: "Segoe UI",
    });
    s.addText(l, {
      x: x + 1.0, y: 5.62, w: 1.9, h: 0.8,
      fontSize: 10.5, color: MUTED, fontFace: "Segoe UI", lineSpacingMultiple: 1.15,
    });
  });
}

pptx.writeFile({ fileName: OUT }).then(() => {
  console.log("deck written: " + path.resolve(OUT));
});
