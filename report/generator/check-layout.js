/**
 * Verifies the custom two-column layout engine did not clip any text.
 *
 * Monkey-patches PDFDocument.prototype.text before make-pdf.js runs, records the
 * vertical extent of every write, then reports any write that ends below the
 * bottom margin — which is how clipped text would manifest.
 */
const PDFDocument = require("pdfkit");

const PAGE_H = 792;
const M_BOT = 54; // must match make-pdf.js
const BOTTOM = PAGE_H - M_BOT;

const writes = [];
const originalText = PDFDocument.prototype.text;

PDFDocument.prototype.text = function (t, x, y, options) {
  const startedAt = typeof y === "number" ? y : this.y;
  const result = originalText.call(this, t, x, y, options);
  writes.push({ start: startedAt, end: this.y, sample: String(t).slice(0, 40) });
  return result;
};

process.argv[2] = process.argv[2] || "out/_layout_check.pdf";
require("./make-pdf.js");

// make-pdf ends the doc synchronously, so the records are complete here.
const overflow = writes.filter((w) => w.end > BOTTOM + 1.5);

console.log("");
console.log("=== LAYOUT VALIDATION ===");
console.log(`text writes recorded : ${writes.length}`);
console.log(`bottom margin        : ${BOTTOM} pt`);
console.log(`writes past margin   : ${overflow.length}`);

if (overflow.length) {
  console.log("");
  console.log("Clipped or overflowing blocks:");
  for (const w of overflow.slice(0, 10)) {
    console.log(`  ends ${w.end.toFixed(1)} (limit ${BOTTOM})  "${w.sample}"`);
  }
  process.exitCode = 1;
} else {
  console.log("RESULT: OK — every block fits inside its column.");
}
