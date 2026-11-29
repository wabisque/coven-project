import { config, Csv, Threads, ThreadError, ValidationError, Workbook } from "@hex-js/hex";
import type { FontFiles, ReportFileTask, ReportSheet, SheetCell } from "#app/Exports/internal";
import { html, minorDigits, pdfDocument, pdfFontFiles, plainAmount, reportAmount } from "#app/Exports/internal";

// A report's sheet as a file (P7, P8): CSV, an Excel workbook or a PDF, made by Hex (`@hex-js/spreadsheets`, `@hex-js/pdf`) as the browser's Export menu makes them — a title and what it covers
// above the columns, headings and totals bold, amounts as numbers in the currency's main unit so they add up in Excel (brackets for a negative), the columns as wide as what's in them, and
// in the PDF the columns again at the top of each page, and who printed it and when at the foot of every one.
export default class ReportFiles {
  // The sheet as a file's bytes, made on a thread of its own (H45) — laying out thousands of rows takes seconds, and the API answers others meanwhile. What a worker has no
  // way to ask for, the fonts' files, goes with it. One that takes longer than `exports.timeout` (90 seconds; nginx waits 120) or more memory than `exports.memory` is stopped, and says to choose less.
  static async make(format: ReportFileTask["format"], sheet: ReportSheet, who: { author: string; foot: string }): Promise<Uint8Array> {
    const task: ReportFileTask = { format, sheet, author: who.author, foot: who.foot, fonts: format == "pdf" ? pdfFontFiles() : null };

    try {
      return await Threads.run<ReportFileTask, Uint8Array>(new URL("./tasks/reportFile.ts", import.meta.url), task, { timeout: config("exports.timeout"), memory: config("exports.memory") });
    } catch(error) {
      if(error instanceof ThreadError && (error.reason == "timeout" || error.reason == "memory"))
        throw new ValidationError({ report: [`That report is too large to make as a ${format == "pdf" ? "PDF" : "file"} in the time there is: choose a shorter period or one account${format == "pdf" ? ", or export xlsx or csv" : ""}.`] });

      throw error;
    }
  }

  // The sheet as CSV (RFC 4180): its title and subtitle, a blank line, the columns, then the rows. A byte order mark leads, so Excel reads "₵" and "–"; amounts are plain (-1250.50);
  // text a spreadsheet would run as a formula (an account called `=HYPERLINK(…)`) has a quote mark put before it.
  static csv(sheet: ReportSheet): string {
    const cell = (value: SheetCell) => value === null ? "" : typeof value == "number" ? plainAmount(value, sheet.currency) : value;

    return Csv.stringify([[sheet.title], [sheet.subtitle], [], [...sheet.columns], ...sheet.rows.map(row => row.cells.map(cell))], { bom: true });
  }

  // The sheet as an .xlsx: one worksheet, its title and subtitle on the first rows, the columns (bold, kept in place as it scrolls) on the fourth.
  static workbook(sheet: ReportSheet, author: string): Buffer {
    const places = minorDigits(sheet.currency);
    const format = `#,##0${places ? "." + "0".repeat(places) : ""}`;
    const amount = `${format};(${format})`;
    const book = new Workbook({ creator: author, title: sheet.title });
    const target = book.sheet(sheet.title.replace(/[:\\/?*[\]]/g, " ").slice(0, 31) || "Report");
    const cell = (value: SheetCell, bold: boolean) => value === null || value === "" ? null : typeof value == "number" ? { value: value / 10 ** places, style: { format: amount, ...bold ? { bold: true } : {} } } : { value, ...bold ? { style: { bold: true } } : {} };

    target.row([{ value: sheet.title, style: { bold: true, size: 14 } }]);
    target.row([{ value: sheet.subtitle, style: { colour: "5B6573" } }]);
    target.row([]);
    target.row(sheet.columns.map(heading => cell(heading, true)));

    for(const row of sheet.rows)
      target.row(row.cells.map(value => cell(value, row.kind != "row")));

    target.freeze({ rows: 4 });

    sheet.columns.forEach((heading, index) => {
      const widest = Math.max(heading.length, ...sheet.rows.map(row => {
        const value = row.cells[index] ?? null;

        return typeof value == "number" ? reportAmount(value, sheet.currency).length + 2 : (value ?? "").length;
      }));

      target.width(index + 1, Math.min(60, Math.max(8, widest + 2)));
    });

    return book.toBuffer();
  }

  // The sheet as a PDF: A4, portrait — or landscape when its columns need the width — its columns repeated at the top of every page, a total's rule above it, amounts right-aligned as the
  // report writes them; `foot` and "Page 2 of 5" at the foot of each.
  static pdf(sheet: ReportSheet, foot: string, author: string, fonts: FontFiles | null): Buffer {
    const texts = sheet.rows.map(row => row.cells.map(value => value === null ? "" : typeof value == "number" ? reportAmount(value, sheet.currency) : value));
    // A column of amounts, or of changes in percent ("+6.1%", "—"), is right-aligned.
    const numeric = sheet.columns.map((_, column) => {
      const cells = sheet.rows.map(row => row.cells[column] ?? null).filter(value => value !== null && value !== "");

      return cells.some(value => typeof value == "number") || (cells.length > 0 && cells.every(value => typeof value == "string" && /^([+−-]?\d[\d,.]*%|—)$/.test(value)));
    });
    // What the columns want, about, to choose the page's way up: text of 8 points is about 4.4 wide a character.
    const wanted = sheet.columns.reduce((sum, heading, column) => sum + Math.min(160, Math.max(heading.length, ...texts.map(row => (row[column] ?? "").length))) * 4.4 + 12, 0);
    const landscape = wanted > 515;
    const cells = (values: readonly string[], tag: "td" | "th") => values.map((value, column) => `<${tag}${numeric[column] ? ' class="n"' : ""}>${html(value)}</${tag}>`).join("");
    const body = sheet.rows.map((row, index) => `<tr class="${row.kind}">${cells(texts[index] ?? [], "td")}</tr>`).join("");
    const markup = `<!doctype html><html><head><title>${html(sheet.title)}</title><style>
      @page { size: A4${landscape ? " landscape" : ""}; margin: 14mm 14mm 16mm }
      body { margin: 0; font-size: 8pt; color: #111 }
      h1 { font-size: 14pt; margin: 0 0 3pt }
      p.sub { margin: 0 0 10pt; color: #5b6573 }
      table { width: 100%; border-collapse: collapse }
      th { text-align: left; font-weight: bold; padding: 3pt 5pt; border-bottom: 1pt solid #111 }
      td { padding: 2.2pt 5pt }
      th.n, td.n { text-align: right }
      tr.heading td { font-weight: bold; padding-top: 6pt }
      tr.total td { font-weight: bold; border-top: 0.75pt solid #111 }
    </style></head><body><h1>${html(sheet.title)}</h1><p class="sub">${html(sheet.subtitle)}</p>
    <table><thead><tr>${cells(sheet.columns, "th")}</tr></thead><tbody>${body}</tbody></table></body></html>`;

    return pdfDocument({ title: sheet.title, author, creator: "Ledger", fontSize: 8 }, fonts).html(markup).footer({ text: (page, pages) => `${foot}   ·   Page ${page} of ${pages}`, align: "centre", size: 7.5 }).toBuffer();
  }
}
