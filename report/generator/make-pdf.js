/**
 * Renders the paper to a two-column PDF in IEEE conference style.
 *
 * pdfkit has no flowing multi-column layout, so this implements one: each block
 * is measured with heightOfString(), placed if it fits the current column, and
 * otherwise moved to the next column or the next page. Tables continue across a
 * column break under a repeated header rather than jumping whole, which keeps
 * columns from ending half empty.
 */
const fs = require("fs");
const path = require("path");
const PDFDocument = require("pdfkit");
const { TITLE, AUTHORS, ABSTRACT, KEYWORDS, BODY, REFERENCES } = require("./content");

const OUT = process.argv[2] || "paper.pdf";

// IEEE conference geometry, in points (US Letter).
const PAGE_W = 612;
const PAGE_H = 792;
const M_TOP = 54; // 0.75 in
const M_BOT = 54;
const M_LEFT = 54;
const M_RIGHT = 54;
const COL_GAP = 18;
const COL_W = (PAGE_W - M_LEFT - M_RIGHT - COL_GAP) / 2; // ~243 pt
const BODY_SIZE = 9.5;

const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
const LETTERS = "ABCDEFGHIJKLMNOP";

const doc = new PDFDocument({
  size: [PAGE_W, PAGE_H],
  margins: { top: M_TOP, bottom: M_BOT, left: M_LEFT, right: M_RIGHT },
  info: { Title: TITLE, Author: AUTHORS.map((a) => a.name).join(", ") },
  autoFirstPage: true,
});
doc.pipe(fs.createWriteStream(OUT));

// ── Layout cursor ──────────────────────────────────────────────────────
let col = 0; // 0 = left, 1 = right
let y = M_TOP;
let pageNo = 1;
/**
 * Where the two-column area starts on page 1. The title and author block spans
 * the full page width, so both columns on page 1 must begin below it. Set once
 * the title block has been laid out; later pages start at the top margin.
 */
let firstPageColumnTop = M_TOP;
let sectionNo = 0;
let subNo = 0;
let tableNo = 0;
let figNo = 0;

function colX(c) {
  return M_LEFT + c * (COL_W + COL_GAP);
}
function bottom() {
  return PAGE_H - M_BOT;
}
function columnTop() {
  return pageNo === 1 ? firstPageColumnTop : M_TOP;
}
function nextColumn() {
  if (col === 0) {
    col = 1;
    y = columnTop();
  } else {
    doc.addPage();
    pageNo += 1;
    col = 0;
    y = M_TOP;
  }
}
/** Ensures `h` points are available, moving column/page if not. */
function need(h) {
  if (y + h > bottom()) nextColumn();
}
function measure(text, opts) {
  return doc.heightOfString(text, { width: COL_W, ...opts });
}

// ── Renderers ──────────────────────────────────────────────────────────
function bodyText(text, { indent = 0, gap = 4.5 } = {}) {
  doc.font("Times-Roman").fontSize(BODY_SIZE);
  const opts = { width: COL_W, align: "justify", lineGap: 1.1, indent };
  const h = measure(text, opts);

  // A paragraph taller than a whole column must be split across columns.
  if (h > bottom() - columnTop()) {
    let buf = "";
    for (const w of text.split(" ")) {
      const trial = buf ? `${buf} ${w}` : w;
      if (y + measure(trial, opts) > bottom()) {
        doc.text(buf, colX(col), y, opts);
        nextColumn();
        buf = w;
      } else {
        buf = trial;
      }
    }
    if (buf) {
      const bh = measure(buf, opts);
      need(bh);
      doc.text(buf, colX(col), y, opts);
      y += bh + gap;
    }
    return;
  }

  need(h);
  doc.text(text, colX(col), y, opts);
  y += h + gap;
}

function h1(text) {
  sectionNo += 1;
  subNo = 0;
  const label = `${ROMAN[sectionNo]}.  ${text.toUpperCase()}`;
  doc.font("Times-Bold").fontSize(9.5);
  const h = measure(label, { align: "center" });
  // Keep a heading with at least a couple of lines of its section.
  need(h + 26);
  y += 8;
  doc.text(label, colX(col), y, { width: COL_W, align: "center" });
  y += h + 4;
}

function h2(text) {
  subNo += 1;
  const label = `${LETTERS[subNo - 1]}.  ${text}`;
  doc.font("Times-BoldItalic").fontSize(9.5);
  const h = measure(label);
  need(h + 22);
  y += 5;
  doc.text(label, colX(col), y, { width: COL_W });
  y += h + 3;
}

function figure(block) {
  figNo += 1;
  const mono = block.lines.join("\n");
  doc.font("Courier").fontSize(6.4);
  const mh = doc.heightOfString(mono, { width: COL_W, lineGap: 0.6 });
  doc.font("Times-Italic").fontSize(8);
  const ch = doc.heightOfString(`Fig. ${figNo}.  ${block.caption}`, {
    width: COL_W,
    align: "center",
  });

  need(mh + ch + 12);
  y += 4;
  doc.font("Courier").fontSize(6.4).text(mono, colX(col), y, { width: COL_W, lineGap: 0.6 });
  y += mh + 3;
  doc
    .font("Times-Italic")
    .fontSize(8)
    .text(`Fig. ${figNo}.  ${block.caption}`, colX(col), y, { width: COL_W, align: "center" });
  y += ch + 6;
}

function table(block) {
  tableNo += 1;
  const n = block.head.length;
  const widths =
    n === 2
      ? [COL_W * 0.42, COL_W * 0.58]
      : n === 3
        ? [COL_W * 0.5, COL_W * 0.25, COL_W * 0.25]
        : Array(n).fill(COL_W / n);
  const PAD = 2.5;
  const FS = 7.6;

  function rowHeight(cells, font) {
    doc.font(font).fontSize(FS);
    let m = 0;
    cells.forEach((c, i) => {
      const h = doc.heightOfString(String(c), { width: widths[i] - PAD * 2 });
      if (h > m) m = h;
    });
    return m + PAD * 2;
  }

  function rule(weight) {
    doc
      .moveTo(colX(col), y)
      .lineTo(colX(col) + COL_W, y)
      .lineWidth(weight)
      .strokeColor("#000")
      .stroke();
  }

  function drawRow(cells, font) {
    const rh = rowHeight(cells, font);
    doc.font(font).fontSize(FS);
    y += PAD;
    let cx = colX(col);
    cells.forEach((c, i) => {
      doc.text(String(c), cx + PAD, y, { width: widths[i] - PAD * 2 });
      cx += widths[i];
    });
    y += rh - PAD;
  }

  const capText = `TABLE ${ROMAN[tableNo] || tableNo}.  ${block.caption.toUpperCase()}`;
  doc.font("Times-Roman").fontSize(7.6);
  const capH = doc.heightOfString(capText, { width: COL_W, align: "center" });
  const headH = rowHeight(block.head, "Times-Bold");

  // Only the caption, header and first two rows must fit before starting; the
  // rest continue in the next column under a repeated header.
  const firstRows = block.rows
    .slice(0, 2)
    .reduce((t, r) => t + rowHeight(r, "Times-Roman"), 0);
  need(capH + headH + firstRows + 12);
  y += 5;

  doc.font("Times-Roman").fontSize(7.6).text(capText, colX(col), y, {
    width: COL_W,
    align: "center",
  });
  y += capH + 2.5;

  rule(0.9);
  drawRow(block.head, "Times-Bold");
  rule(0.5);

  for (const r of block.rows) {
    const rh = rowHeight(r, "Times-Roman");
    // No room for this row: close the table here and resume in the next column.
    if (y + rh + 2 > bottom()) {
      rule(0.9);
      nextColumn();
      doc
        .font("Times-Roman")
        .fontSize(7.6)
        .text(`TABLE ${ROMAN[tableNo] || tableNo} (continued)`, colX(col), y, {
          width: COL_W,
          align: "center",
        });
      y = doc.y + 2.5;
      rule(0.9);
      drawRow(block.head, "Times-Bold");
      rule(0.5);
    }
    drawRow(r, "Times-Roman");
  }

  rule(0.9);
  y += 7;
}

function references() {
  h1("References");
  doc.font("Times-Roman").fontSize(8.2);
  REFERENCES.forEach((r, i) => {
    const indent = 16;
    const opts = { width: COL_W - indent, align: "left", lineGap: 0.5 };
    const h = doc.heightOfString(r, opts);
    need(h + 3);
    doc.text(`[${i + 1}]`, colX(col), y, { width: 14 });
    doc.text(r, colX(col) + indent, y, opts);
    y += h + 2.5;
  });
}

// ── Title block: spans the full page width ─────────────────────────────
{
  const fullW = PAGE_W - M_LEFT - M_RIGHT;
  doc.font("Times-Bold").fontSize(18);
  const th = doc.heightOfString(TITLE, { width: fullW, align: "center" });
  doc.text(TITLE, M_LEFT, y, { width: fullW, align: "center" });
  y += th + 14;

  // Authors sit side by side across the page, as IEEE lays them out.
  const slotW = fullW / AUTHORS.length;
  const authorTop = y;
  let deepest = y;

  AUTHORS.forEach((a, i) => {
    const x = M_LEFT + i * slotW;
    let ay = authorTop;

    doc.font("Times-Roman").fontSize(11);
    doc.text(a.name, x, ay, { width: slotW, align: "center" });
    ay += 14;

    doc.fontSize(9);
    for (const line of [a.id, a.dept, a.org, a.city]) {
      if (!line) continue;
      doc.text(line, x, ay, { width: slotW, align: "center" });
      ay += 11;
    }

    if (ay > deepest) deepest = ay;
  });

  y = deepest + 16;

  // Both columns on this page begin here, clear of the full-width title block.
  firstPageColumnTop = y;
}

// Abstract and keywords open the left column, bold as IEEE does.
//
// The width MUST be set on the first call of each continued run. pdfkit fixes
// the wrap width when a continued run starts, so omitting it here made the text
// wrap at full page width and overlap the right-hand column.
{
  const runOpts = { width: COL_W, align: "justify" };

  doc.font("Times-BoldItalic").fontSize(9.5);
  doc.text("Abstract— ", colX(col), y, { ...runOpts, continued: true });
  doc.font("Times-Bold").fontSize(9.5);
  doc.text(ABSTRACT, { ...runOpts });
  y = doc.y + 6;

  doc.font("Times-BoldItalic").fontSize(9.5);
  doc.text("Keywords— ", colX(col), y, { ...runOpts, continued: true });
  doc.font("Times-Roman").fontSize(9.5);
  doc.text(KEYWORDS, { ...runOpts });
  y = doc.y + 6;
}

for (const block of BODY) {
  switch (block.type) {
    case "h1":
      h1(block.text);
      break;
    case "h2":
      h2(block.text);
      break;
    case "p0":
      bodyText(block.text, { indent: 0 });
      break;
    case "p":
      bodyText(block.text, { indent: 11 });
      break;
    case "table":
      table(block);
      break;
    case "figure":
      figure(block);
      break;
    default:
      throw new Error(`unknown block type ${block.type}`);
  }
}

references();

doc.end();
console.log(`PDF written: ${path.resolve(OUT)}`);
