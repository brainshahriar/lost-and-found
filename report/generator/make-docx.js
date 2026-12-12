/**
 * Renders the paper to an IEEE-style two-column .docx.
 *
 * Two sections: the title block spans the full page width, then a continuous
 * section break switches to two columns for the abstract onward - the same
 * structure as the official IEEE conference template.
 */
const fs = require("fs");
const path = require("path");
const {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  SectionType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
  convertInchesToTwip,
} = require("docx");

const { TITLE, AUTHORS, ABSTRACT, KEYWORDS, BODY, REFERENCES } = require("./content");

const OUT = process.argv[2] || "paper.docx";

const FONT = "Times New Roman";
const BODY_HALF_PT = 19; // 9.5 pt
const MARGIN = convertInchesToTwip(0.75);
const COL_SPACE = 360; // 18 pt gutter
// Letter width 12240 twips, minus margins and the gutter, split in two.
const COL_WIDTH = Math.floor((12240 - MARGIN * 2 - COL_SPACE) / 2);

const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
const LETTERS = "ABCDEFGHIJKLMNOP";

let sectionNo = 0;
let subNo = 0;
let tableNo = 0;
let figNo = 0;

const NO_BORDER = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };

/**
 * docx applies a single-line grid at TABLE level unless told otherwise, and that
 * grid draws on top of our cell-level rules. Every table therefore switches the
 * whole grid off and relies on cell borders for the three-rule academic look.
 */
const NO_TABLE_BORDERS = {
  top: NO_BORDER,
  bottom: NO_BORDER,
  left: NO_BORDER,
  right: NO_BORDER,
  insideHorizontal: NO_BORDER,
  insideVertical: NO_BORDER,
};
const RULE = (size) => ({ style: BorderStyle.SINGLE, size, color: "000000" });

function body(text, { indent = 0, spaceAfter = 90 } = {}) {
  return new Paragraph({
    alignment: AlignmentType.JUSTIFIED,
    spacing: { after: spaceAfter, line: 240 },
    indent: indent ? { firstLine: indent } : undefined,
    children: [new TextRun({ text, font: FONT, size: BODY_HALF_PT })],
  });
}

function h1(text) {
  sectionNo += 1;
  subNo = 0;
  return new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 220, after: 110 },
    children: [
      new TextRun({
        text: `${ROMAN[sectionNo]}.  ${text.toUpperCase()}`,
        font: FONT,
        size: BODY_HALF_PT,
      }),
    ],
  });
}

function h2(text) {
  subNo += 1;
  return new Paragraph({
    spacing: { before: 150, after: 80 },
    children: [
      new TextRun({
        text: `${LETTERS[subNo - 1]}.  ${text}`,
        font: FONT,
        size: BODY_HALF_PT,
        italics: true,
        bold: true,
      }),
    ],
  });
}

/** Monospace block plus a centred "Fig. n." caption. */
function figure(block) {
  figNo += 1;
  const out = block.lines.map(
    (line) =>
      new Paragraph({
        spacing: { after: 0, line: 200 },
        children: [
          new TextRun({
            text: line || " ",
            font: "Consolas",
            size: 13, // 6.5 pt
          }),
        ],
      }),
  );

  out.unshift(new Paragraph({ spacing: { before: 120, after: 0 }, children: [] }));
  out.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 80, after: 150 },
      children: [
        new TextRun({ text: `Fig. ${figNo}.  ${block.caption}`, font: FONT, size: 16 }),
      ],
    }),
  );
  return out;
}

function cell(text, { bold = false, width, last = false, headerRule = false } = {}) {
  return new TableCell({
    width: { size: width, type: WidthType.DXA },
    margins: { top: 40, bottom: 40, left: 60, right: 60 },
    borders: {
      top: headerRule ? RULE(9) : NO_BORDER,
      bottom: headerRule ? RULE(4) : last ? RULE(9) : NO_BORDER,
      left: NO_BORDER,
      right: NO_BORDER,
    },
    children: [
      new Paragraph({
        spacing: { after: 0, line: 220 },
        children: [new TextRun({ text: String(text), font: FONT, size: 15, bold })], // 7.5pt
      }),
    ],
  });
}

/** Three-rule academic table with a centred small-caps caption above. */
function table(block) {
  tableNo += 1;
  const n = block.head.length;
  const widths =
    n === 2
      ? [Math.floor(COL_WIDTH * 0.42), Math.floor(COL_WIDTH * 0.58)]
      : Array(n).fill(Math.floor(COL_WIDTH / n));

  const rows = [
    new TableRow({
      tableHeader: true,
      children: block.head.map((h, i) =>
        cell(h, { bold: true, width: widths[i], headerRule: true }),
      ),
    }),
    ...block.rows.map((r, ri) =>
      new TableRow({
        children: r.map((c, i) =>
          cell(c, { width: widths[i], last: ri === block.rows.length - 1 }),
        ),
      }),
    ),
  ];

  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 160, after: 60 },
      children: [
        new TextRun({
          text: `TABLE ${ROMAN[tableNo] || tableNo}.  ${block.caption}`,
          font: FONT,
          size: 15,
        }),
      ],
    }),
    new Table({
      width: { size: COL_WIDTH, type: WidthType.DXA },
      layout: "fixed",
      borders: NO_TABLE_BORDERS,
      rows,
    }),
    new Paragraph({ spacing: { after: 160 }, children: [] }),
  ];
}

// ── Title section (single column, full width) ──────────────────────────
const titleChildren = [
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: 240 },
    children: [new TextRun({ text: TITLE, font: FONT, size: 36, bold: true })], // 18pt
  }),
];

/** One author block: name, student ID, then affiliation lines. */
function authorCell(a) {
  const lines = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 20 },
      children: [new TextRun({ text: a.name, font: FONT, size: 22 })], // 11pt
    }),
  ];

  for (const line of [a.id, a.dept, a.org, a.city]) {
    if (!line) continue;
    lines.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 0 },
        children: [new TextRun({ text: line, font: FONT, size: 18 })], // 9pt
      }),
    );
  }

  return new TableCell({
    width: { size: Math.floor((12240 - MARGIN * 2) / AUTHORS.length), type: WidthType.DXA },
    margins: { top: 0, bottom: 0, left: 80, right: 80 },
    borders: {
      top: NO_BORDER,
      bottom: NO_BORDER,
      left: NO_BORDER,
      right: NO_BORDER,
    },
    children: lines,
  });
}

// Authors side by side in a borderless table, as IEEE lays them out.
titleChildren.push(
  new Table({
    width: { size: 12240 - MARGIN * 2, type: WidthType.DXA },
    layout: "fixed",
    borders: NO_TABLE_BORDERS,
    rows: [new TableRow({ children: AUTHORS.map(authorCell) })],
  }),
  new Paragraph({ spacing: { after: 260 }, children: [] }),
);
// ── Two-column section: abstract onward ────────────────────────────────
const colChildren = [
  new Paragraph({
    alignment: AlignmentType.JUSTIFIED,
    spacing: { after: 120 },
    children: [
      new TextRun({ text: "Abstract—", font: FONT, size: BODY_HALF_PT, bold: true, italics: true }),
      new TextRun({ text: ABSTRACT, font: FONT, size: BODY_HALF_PT, bold: true }),
    ],
  }),
  new Paragraph({
    alignment: AlignmentType.JUSTIFIED,
    spacing: { after: 200 },
    children: [
      new TextRun({ text: "Keywords—", font: FONT, size: BODY_HALF_PT, bold: true, italics: true }),
      new TextRun({ text: KEYWORDS, font: FONT, size: BODY_HALF_PT }),
    ],
  }),
];

for (const block of BODY) {
  switch (block.type) {
    case "h1":
      colChildren.push(h1(block.text));
      break;
    case "h2":
      colChildren.push(h2(block.text));
      break;
    case "p0":
      colChildren.push(body(block.text, { indent: 0 }));
      break;
    case "p":
      colChildren.push(body(block.text, { indent: 220 }));
      break;
    case "table":
      colChildren.push(...table(block));
      break;
    case "figure":
      colChildren.push(...figure(block));
      break;
    default:
      throw new Error(`unknown block type ${block.type}`);
  }
}

// References
colChildren.push(h1("References"));
REFERENCES.forEach((r, i) => {
  colChildren.push(
    new Paragraph({
      alignment: AlignmentType.JUSTIFIED,
      spacing: { after: 60, line: 220 },
      indent: { left: 300, hanging: 300 },
      children: [new TextRun({ text: `[${i + 1}]\t${r}`, font: FONT, size: 17 })], // 8.5pt
    }),
  );
});

const pageSetup = {
  page: {
    size: { width: 12240, height: 15840 },
    margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
  },
};

const doc = new Document({
  creator: AUTHORS[0].name,
  title: TITLE,
  description: "IEEE-format conference paper",
  sections: [
    {
      // Default start (not CONTINUOUS): a continuous break on the very first
      // section makes Word overlay the following two-column text on the title.
      properties: { ...pageSetup },
      children: titleChildren,
    },
    {
      properties: {
        ...pageSetup,
        type: SectionType.CONTINUOUS,
        column: { count: 2, space: COL_SPACE, equalWidth: true },
      },
      children: colChildren,
    },
  ],
});

Packer.toBuffer(doc).then((buf) => {
  fs.writeFileSync(OUT, buf);
  console.log(`DOCX written: ${path.resolve(OUT)} (${(buf.length / 1024).toFixed(1)} KB)`);
  console.log(`Column width used: ${COL_WIDTH} twips (${(COL_WIDTH / 1440).toFixed(2)} in)`);
});
