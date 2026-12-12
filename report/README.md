# IEEE Conference Paper

| File | Description |
|---|---|
| `NSU-Lost-and-Found-IEEE-Paper.pdf` | 4-page two-column IEEE paper, ready to print |
| `NSU-Lost-and-Found-IEEE-Paper.docx` | Same paper in Word, for editing |

Edit the `.docx` directly in Word for small changes such as your student ID or
affiliation.

## Regenerating both files

All prose, tables and references live in one file — `generator/content.js` — so
the PDF and Word versions can never disagree. To change the text and rebuild:

```bash
cd report/generator
npm install
npm run all      # writes both files to ../
npm run check    # verifies no text overflows its column
```

`make-pdf.js` implements a small two-column layout engine (pdfkit has no flowing
multi-column support), including tables that continue into the next column under a
repeated header. `check-layout.js` measures every text write and reports any block
that would overflow its column.
