import type { PrintedDocument } from "#app/Exports/internal";
import { html, pdfDocument } from "#app/Exports/internal";

// An invoice or credit note as a PDF (I9), drawn from its printed form (PrintedDocuments), the browser's printedPdf.ts laid out in HTML and CSS for Hex's PDF: A4, portrait. At the top, its title
// and number, and who it's from on the right; under a rule, who it's to and the facts beside them (the dates, the amount due); then its lines — description, quantity, price, tax and amount
// — under their headings, the headings again on a page the lines run onto, and what they add up to, right-aligned, the total and what's due bold above a rule; then its notes. Each page ends
// with the document's foot and "Page 1 of 2".
export default class DocumentPdf {
  static render(printed: PrintedDocument, author: string): Buffer {
    const lines = (values: readonly string[]) => values.map((value, index) => `<div${index == 0 ? ' class="first"' : ""}>${html(value)}</div>`).join("");
    const markup = `<!doctype html><html><head><title>${html(`${printed.title} ${printed.number}`)}</title><style>
      @page { size: A4; margin: 17mm 17mm 20mm }
      body { margin: 0; font-size: 9pt; color: #111; line-height: 1.35 }
      table { border-collapse: collapse }
      .top { width: 100% }
      .top td { vertical-align: top }
      .title { font-size: 20pt; font-weight: bold; letter-spacing: 0.5pt }
      .number { font-size: 11pt; color: #5b6573 }
      .from { text-align: right; width: 50% }
      .first { font-weight: bold }
      hr { border: 0; border-top: 0.75pt solid #999; margin: 12pt 0 }
      .parties { width: 100% }
      .parties td { vertical-align: top }
      .label { font-size: 7.5pt; font-weight: bold; color: #5b6573; margin-bottom: 2pt }
      .parties td.side { width: 46% }
      .facts { width: 100% }
      .facts td { padding: 1pt 0 }
      .facts td.v { text-align: right }
      .strong { font-weight: bold }
      .lines { width: 100%; margin-top: 16pt }
      .lines th { font-size: 7.5pt; font-weight: bold; color: #5b6573; text-align: left; padding: 4pt 5pt; border-bottom: 0.75pt solid #111 }
      .lines td { padding: 4pt 5pt; border-bottom: 0.5pt solid #ddd }
      .lines .n { text-align: right }
      .totals { width: 52%; margin-left: auto; margin-top: 10pt }
      .totals td { padding: 2pt 5pt }
      .totals td.v { text-align: right }
      .totals tr.total td { font-weight: bold; border-top: 0.75pt solid #111 }
      .totals tr.due td { font-weight: bold; font-size: 11pt; border-top: 0.75pt solid #111 }
      .notes { margin-top: 18pt; font-size: 8.5pt }
      .notes .label { margin-bottom: 3pt }
    </style></head><body>
    <table class="top"><tr><td><div class="title">${html(printed.title)}</div><div class="number">${html(printed.number)}</div></td><td class="from">${lines(printed.from)}</td></tr></table>
    <hr>
    <table class="parties"><tr>
      <td><div class="label">${html(printed.toHeading.toUpperCase())}</div>${lines(printed.to)}</td>
      <td class="side"><table class="facts">${printed.facts.map(fact => `<tr class="${fact.strong ? "strong" : ""}"><td>${html(fact.label)}</td><td class="v">${html(fact.value)}</td></tr>`).join("")}</table></td>
    </tr></table>
    <table class="lines"><thead><tr><th>DESCRIPTION</th><th class="n">QTY</th><th class="n">PRICE</th><th>TAX</th><th class="n">AMOUNT</th></tr></thead><tbody>${printed.lines.map(line => `<tr><td>${html(line.description)}</td><td class="n">${html(line.quantity)}</td><td class="n">${html(line.price)}</td><td>${html(line.tax)}</td><td class="n">${html(line.amount)}</td></tr>`).join("")}</tbody></table>
    <table class="totals">${printed.totals.map(total => `<tr class="${total.kind}"><td>${html(total.label)}</td><td class="v">${html(total.value)}</td></tr>`).join("")}</table>
    ${printed.notes.trim() ? `<div class="notes"><div class="label">NOTES</div>${printed.notes.split("\n").map(line => `<div>${html(line)}</div>`).join("")}</div>` : ""}
    </body></html>`;

    return pdfDocument({ title: `${printed.title} ${printed.number}`, author, creator: "Ledger", fontSize: 9 }).html(markup).footer({ text: (page, pages) => `${printed.foot}   ·   Page ${page} of ${pages}`, align: "centre", size: 7.5 }).toBuffer();
  }
}
