import type { Request } from "@hex-js/hex";
import { ValidationError } from "@hex-js/hex";
import Balances from "#app/Support/Balances";
import CashFlow from "#app/Support/CashFlow";
import type CurrentOrganisation from "#app/Support/CurrentOrganisation";
import Journal from "#app/Support/Journal";
import ReportPeriods from "#app/Support/ReportPeriods";
import Settlement from "#app/Support/Settlement";
import Statements from "#app/Support/Statements";
import Today from "#app/Support/Today";
import VatSummary from "#app/Support/VatSummary";
import type { PartySide, ReportCompare, ReportPeriod } from "#app/Support/internal";

// An organisation's reports (P1–P12; the stub's profitAndLoss(), balanceSheet(), trialBalance() and generalLedger()): read
// by everyone in it, a viewer too, and worked out from the entries, so there's nothing to change. A report covers a period
// — a preset following the fiscal year, or a custom `from` and `to` — or is as at a day (`as_at`, today if none), and may be
// compared with the period or month before, or the same one last year (`compare`). What isn't asked for is the default; what
// isn't a period, a day or a comparison is refused, on its field.
// How many lines of the general ledger a page has, unless `per_page` says (1 to 500).
const LEDGER_LINES_PER_PAGE = 100;

export default class ReportController {
  private readonly current: CurrentOrganisation;

  constructor(current: CurrentOrganisation) {
    this.current = current;
  }

  async profitAndLoss(request: Request) {
    return Statements.profitAndLoss(this.current.organisation, this.columns(request));
  }

  async balanceSheet(request: Request) {
    return Statements.balanceSheet(this.current.organisation, this.days(request));
  }

  async trialBalance(request: Request) {
    return Statements.trialBalance(this.current.organisation, this.days(request));
  }

  // One account's ledger, or every account's, in pages of lines if asked (`page`).
  async generalLedger(request: Request) {
    const organisation = this.current.organisation;
    const id = request.integer("account");
    const account = id ? await organisation.related("accounts").where("id", id).firstOrFail() : null;
    const range = this.columns(request, "none")[0];

    // With a `page`, that page of its lines; without, all of them, as an export of the ledger needs.
    const paging = request.has("page") ? { page: Math.max(1, request.integer("page", 1)), size: Math.min(500, Math.max(1, request.integer("per_page", LEDGER_LINES_PER_PAGE))) } : null;

    return Statements.generalLedger(organisation, range ?? { from: Today.date(), to: Today.date() }, account, paging);
  }

  async cashFlow(request: Request) {
    return CashFlow.of(this.current.organisation, this.columns(request));
  }

  async vatSummary(request: Request) {
    return VatSummary.of(this.current.organisation, this.columns(request));
  }

  // What's owed on a side of the books (P13), `side` Receivables or Payables, as at a day: each contact's, by how overdue it
  // is — not yet due, 1–30, 31–60, 61–90 and over 90 days — and what the side's accounts add up to.
  async ageing(request: Request) {
    const organisation = this.current.organisation;
    const side = request.string("side") || "Receivables";
    const asAt = request.string("as_at") || Today.date();

    if(side != "Receivables" && side != "Payables")
      throw new ValidationError({ side: ["Choose Receivables or Payables."] });

    if(!Journal.isDay(asAt))
      throw new ValidationError({ as_at: ["Enter the day the report is as at."] });

    const settled = await Settlement.side(organisation, side as PartySide, { upTo: asAt });
    const contacts = (await organisation.related("contacts").get()).all();
    const rows = contacts
      .map((contact) => ({ contact_id: contact.id, name: contact.name, archived: contact.archived, ageing: Settlement.ageing(settled.get(contact.id), asAt) }))
      .filter((row) => Object.values(row.ageing).some(Boolean))
      .sort((a, b) => a.name.localeCompare(b.name));
    const sum = (part: keyof typeof rows[number]["ageing"]) => rows.reduce((total, row) => total + row.ageing[part], 0);
    const accounts = (await organisation.related("accounts").where("sub_type", side).get()).all();
    const standing = await Balances.of(organisation, accounts, asAt);

    return {
      currency: organisation.currency,
      side,
      as_at: asAt,
      rows,
      totals: { not_due: sum("not_due"), up_to_30: sum("up_to_30"), up_to_60: sum("up_to_60"), up_to_90: sum("up_to_90"), over_90: sum("over_90"), total: sum("total") },
      balance: accounts.reduce((total, account) => total + (standing.get(account.id)?.base_balance ?? 0), 0),
      recorded: await organisation.related("entries").where("date", "<=", asAt).exists(),
    };
  }

  // The period the report covers, and the one it's compared with.
  private columns(request: Request, compare: ReportCompare | null = null) {
    const period = (request.string("period") || "this-month") as ReportPeriod;
    const from = request.string("from") || null;
    const to = request.string("to") || null;

    if(!ReportPeriods.periods.includes(period))
      throw new ValidationError({ period: ["Choose a period from the list."] });

    if(from != null && !Journal.isDay(from))
      throw new ValidationError({ from: ["Enter the day the period starts."] });

    if(to != null && !Journal.isDay(to))
      throw new ValidationError({ to: ["Enter the day the period ends."] });

    return ReportPeriods.ranges(period, from, to, compare ?? this.compare(request), Today.date(), this.current.organisation.fiscal_year_start);
  }

  // The days a balance report is as at: the one asked for, and the one it's compared with.
  private days(request: Request) {
    const asAt = request.string("as_at") || Today.date();

    if(!Journal.isDay(asAt))
      throw new ValidationError({ as_at: ["Enter the day the report is as at."] });

    return ReportPeriods.days(asAt, this.compare(request));
  }

  private compare(request: Request): ReportCompare {
    const compare = (request.string("compare") || "none") as ReportCompare;

    if(!ReportPeriods.compares.includes(compare))
      throw new ValidationError({ compare: ["Choose what to compare it with."] });

    return compare;
  }
}
