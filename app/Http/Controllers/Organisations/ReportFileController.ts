import type { Request } from "@hex-js/hex";
import { Response, ValidationError } from "@hex-js/hex";
import ReportFiles from "#app/Exports/ReportFiles";
import ReportSheets from "#app/Exports/ReportSheets";
import type { ReportSheet } from "#app/Exports/internal";
import { fullDate } from "#app/Exports/internal";
import ReportController from "#app/Http/Controllers/Organisations/ReportController";
import type CurrentOrganisation from "#app/Support/CurrentOrganisation";
import Today from "#app/Support/Today";
import { MOST_FILE_ROWS, MOST_PDF_ROWS, signedIn } from "#app/Http/internal";

// A report as a file to keep or send (P7, P8): `GET …/reports/{report}/export?format=csv|xlsx|pdf`, with the query the report itself takes — `period`, `from`, `to`, `as_at`, `compare`, `account`,
// `side` — and the page's switches, `summary=1` and `zeros=1`. It asks the report's own controller for the data, so what's in the file is what the page shows, and lays it out as the Export menu
// does. A report with nothing recorded in it is a 422, as the menu is off for one. Anyone in the organisation may read the reports, so may export them.
export default class ReportFileController {
  private readonly current: CurrentOrganisation;
  private readonly reports: ReportController;

  constructor(current: CurrentOrganisation) {
    this.current = current;
    this.reports = new ReportController(current);
  }

  async show(request: Request) {
    const format = request.string("format");

    if(format != "csv" && format != "xlsx" && format != "pdf")
      throw new ValidationError({ format: ["Choose csv, xlsx or pdf."] });

    const sheet = await this.sheet(request);

    if(!sheet)
      throw new ValidationError({ report: ["Nothing was recorded in that period, so there's nothing to export."] });

    // A file is made in this process, which does nothing else meanwhile: a report too long for one says what to do, and is not made.
    if(sheet.rows.length > MOST_FILE_ROWS || (format == "pdf" && sheet.rows.length > MOST_PDF_ROWS))
      throw new ValidationError({ report: [`That report has ${sheet.rows.length.toLocaleString("en-GH")} rows, too many for a ${format == "pdf" ? "PDF" : "file"} (${(format == "pdf" ? MOST_PDF_ROWS : MOST_FILE_ROWS).toLocaleString("en-GH")} at most): ${format == "pdf" ? "choose a shorter period or one account, or export it as xlsx or csv." : "choose a shorter period or one account."}`] });

    const user = await signedIn(request);

    if(format == "csv")
      return Response.download(ReportFiles.csv(sheet), `${sheet.filename}.csv`);

    if(format == "xlsx")
      return Response.download(ReportFiles.workbook(sheet, user.name), `${sheet.filename}.xlsx`);

    return Response.download(ReportFiles.pdf(sheet, `Printed from Ledger on ${fullDate(Today.date())} by ${user.name}`, user.name), `${sheet.filename}.pdf`);
  }

  private async sheet(request: Request): Promise<ReportSheet | null> {
    const name = this.current.organisation.name;
    const switches = { summary: request.string("summary") == "1", zeros: request.string("zeros") == "1" };

    switch(request.route("report")) {
      case "profit-and-loss": return ReportSheets.profitAndLoss(name, await this.reports.profitAndLoss(request) as never, switches);
      case "balance-sheet": return ReportSheets.balanceSheet(name, await this.reports.balanceSheet(request) as never, switches);
      case "cash-flow": return ReportSheets.cashFlow(name, await this.reports.cashFlow(request) as never, switches);
      case "trial-balance": return ReportSheets.trialBalance(name, await this.reports.trialBalance(request) as never, switches);
      case "general-ledger": return ReportSheets.generalLedger(name, await this.reports.generalLedger(request) as never);
      case "vat-summary": return ReportSheets.vatSummary(name, await this.reports.vatSummary(request) as never);
      case "ageing": return ReportSheets.ageing(name, await this.reports.ageing(request) as never);
      default: throw new ValidationError({ report: ["Choose a report from the list."] });
    }
  }
}
