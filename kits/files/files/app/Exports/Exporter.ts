import { config, Csv, Threads, ThreadError, ValidationError, Workbook } from "@coven-js/coven";
import type { ExportTask, FontFiles, Sheet } from "#app/Exports/internal";
import { html, pdfDocument, pdfFontFiles, shown } from "#app/Exports/internal";

// A sheet as a file: CSV, an Excel workbook or a PDF, made by Coven (`Csv`, `Workbook`, `Pdf`) — a title and what it covers above the columns, the columns as wide as what's in them, in the PDF the
// columns again at the top of each page and "Page 2 of 5" at the foot of every one.
//
//   const file = await Exporter.make("xlsx", { title: "Members", subtitle: "Acme", filename: "members", columns: ["Name", "Email"], rows: [["Ama", "ama@example.test"]] }, { author: "Ama", foot: "Printed by Ama" });
//   return Response.download(file, "members.xlsx");
export default class Exporter {
  // The sheet as a file's bytes, made on a thread of its own — laying out thousands of rows takes seconds, and the app answers others meanwhile. What a worker has no way to ask for, the fonts'
  // files, goes with it. One that takes longer than `exports.timeout` or more memory than `exports.memory` is stopped, and the request is refused (422) saying to ask for less.
  static async make(format: ExportTask["format"], sheet: Sheet, who: { author: string; foot: string }): Promise<Uint8Array> {
    const task: ExportTask = { format, sheet, author: who.author, foot: who.foot, creator: String(config("app.name")), fonts: format == "pdf" ? pdfFontFiles() : null };

    try {
      return await Threads.run<ExportTask, Uint8Array>(new URL("./tasks/exportFile.ts", import.meta.url), task, { timeout: config("exports.timeout"), memory: config("exports.memory") });
    } catch(error) {
      if(error instanceof ThreadError && (error.reason == "timeout" || error.reason == "memory"))
        throw new ValidationError({ format: [`That is too much to make as a ${format == "pdf" ? "PDF" : "file"} in the time there is: ask for less${format == "pdf" ? ", or take it as xlsx or csv" : ""}.`] });

      throw error;
    }
  }

  // The sheet as CSV (RFC 4180): its title and subtitle, a blank line, the columns, then the rows. A byte order mark leads, so Excel reads accented and non-Latin text; text a spreadsheet would run as
  // a formula (a name like `=HYPERLINK(…)`) has a quote mark put before it.
  static csv(sheet: Sheet): string {
    return Csv.stringify([[sheet.title], [sheet.subtitle], [], [...sheet.columns], ...sheet.rows.map(row => row.map(value => value === null ? "" : String(value)))], { bom: true });
  }

  // The sheet as an .xlsx: one worksheet, its title and subtitle on the first rows, the columns (bold, kept in place as it scrolls) on the fourth, numbers kept as numbers.
  static workbook(sheet: Sheet, author: string): Buffer {
    const book = new Workbook({ creator: author, title: sheet.title });
    const target = book.sheet(sheet.title.replace(/[:\\/?*[\]]/g, " ").slice(0, 31) || "Sheet");

    target.row([{ value: sheet.title, style: { bold: true, size: 14 } }]);
    target.row([{ value: sheet.subtitle, style: { colour: "5B6573" } }]);
    target.row([]);
    target.row(sheet.columns.map(heading => ({ value: heading, style: { bold: true } })));

    for(const row of sheet.rows)
      target.row(row.map(value => value === null || value === "" ? null : value));

    target.freeze({ rows: 4 });

    sheet.columns.forEach((heading, index) => {
      const widest = Math.max(heading.length, ...sheet.rows.map(row => shown(row[index] ?? null).length));

      target.width(index + 1, Math.min(60, Math.max(8, widest + 2)));
    });

    return book.toBuffer();
  }

  // The sheet as a PDF: A4, portrait — or landscape when its columns need the width — its columns repeated at the top of every page, numbers right-aligned; `foot` and "Page 2 of 5" at the foot of each.
  static pdf(sheet: Sheet, foot: string, author: string, creator: string, fonts: FontFiles | null): Buffer {
    const texts = sheet.rows.map(row => row.map(shown));
    const numeric = sheet.columns.map((_, column) => sheet.rows.some(row => typeof row[column] == "number"));
    // What the columns want, about, to choose the page's way up: text of 8 points is about 4.4 wide a character.
    const wanted = sheet.columns.reduce((sum, heading, column) => sum + Math.min(160, Math.max(heading.length, ...texts.map(row => (row[column] ?? "").length))) * 4.4 + 12, 0);
    const cells = (values: readonly string[], tag: "td" | "th") => values.map((value, column) => `<${tag}${numeric[column] ? ' class="n"' : ""}>${html(value)}</${tag}>`).join("");
    const body = texts.map(row => `<tr>${cells(row, "td")}</tr>`).join("");
    const markup = `<!doctype html><html><head><title>${html(sheet.title)}</title><style>
      @page { size: A4${wanted > 515 ? " landscape" : ""}; margin: 14mm 14mm 16mm }
      body { margin: 0; font-size: 8pt; color: #111 }
      h1 { font-size: 14pt; margin: 0 0 3pt }
      p.sub { margin: 0 0 10pt; color: #5b6573 }
      table { width: 100%; border-collapse: collapse }
      th { text-align: left; font-weight: bold; padding: 3pt 5pt; border-bottom: 1pt solid #111 }
      td { padding: 2.2pt 5pt }
      th.n, td.n { text-align: right }
    </style></head><body><h1>${html(sheet.title)}</h1><p class="sub">${html(sheet.subtitle)}</p>
    <table><thead><tr>${cells(sheet.columns, "th")}</tr></thead><tbody>${body}</tbody></table></body></html>`;

    return pdfDocument({ title: sheet.title, author, creator, fontSize: 8 }, fonts).html(markup).footer({ text: (page, pages) => `${foot}   ·   Page ${page} of ${pages}`, align: "centre", size: 7.5 }).toBuffer();
  }
}
