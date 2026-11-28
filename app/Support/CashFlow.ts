import type Account from "#app/Models/Account";
import EntryLine from "#app/Models/EntryLine";
import type Organisation from "#app/Models/Organisation";
import AccountTypes from "#app/Support/AccountTypes";
import Balances from "#app/Support/Balances";
import ReportPeriods from "#app/Support/ReportPeriods";
import type { CashFlowClass, ReportColumn, StatementRow } from "#app/Support/internal";

// The cash flow statement for a period (P11; the stub's cashFlow()), the direct method: cash and bank at the start; what
// each account on the other side of the cash lines brought in or paid out, by its class (operating, investing, financing),
// with each class's net; the net change; what exchange rates did to cash in another currency; and cash and bank at the end,
// which those add up to. Per column, in the base currency.
export default class CashFlow {
  static async of(organisation: Organisation, columns: readonly ReportColumn[]) {
    const accounts = (await organisation.related("accounts").get()).all();
    const cash = accounts.filter((account) => account.sub_type == "Cash and bank");
    const cashIds = cash.map((account) => account.id);
    const width = columns.length;
    const cashOn = async (day: string) => {
      const standing = await Balances.of(organisation, cash, day);

      return cash.reduce((sum, account) => sum + (standing.get(account.id)?.base_balance ?? 0), 0);
    };
    // What each other account brought into cash and bank (or took out), per column: in an entry with cash lines, each line
    // that isn't cash or bank accounts for the opposite of its own amount, so together they make up the cash that moved.
    // Moves between cash accounts make up nothing, and the opening entry is where the books start, not money moving: its
    // cash is cash at the start.
    const flows = new Map<number, number[]>();

    for(const [column, range] of columns.entries()) {
      for(const [accountId, moved] of await CashFlow.moved(organisation, cashIds, range)) {
        const amounts = flows.get(accountId) ?? Array.from({ length: width }, () => 0);

        amounts[column] = -moved;
        flows.set(accountId, amounts);
      }
    }

    const section = (kind: CashFlowClass) => {
      const rows: StatementRow[] = accounts
        .filter((account) => !cashIds.includes(account.id) && CashFlow.classOf(account) == kind && flows.get(account.id)?.some(Boolean))
        .sort((a, b) => (a.code ?? "").localeCompare(b.code ?? ""))
        .map((account) => ({ account_id: account.id, code: account.code, name: account.name, amounts: flows.get(account.id) ?? [] }));

      return { rows, totals: Array.from({ length: width }, (_, column) => rows.reduce((sum, row) => sum + (row.amounts[column] ?? 0), 0)) };
    };
    const operating = section("operating");
    const investing = section("investing");
    const financing = section("financing");
    const netChange = operating.totals.map((value, column) => value + (investing.totals[column] ?? 0) + (financing.totals[column] ?? 0));
    const opening = await CashFlow.opening(organisation, cashIds);
    const start = await Promise.all(columns.map(async (range) => await cashOn(ReportPeriods.dayBefore(range.from ?? range.to)) + (opening && opening.date >= (range.from ?? "") && opening.date <= range.to ? opening.cash : 0)));
    const end = await Promise.all(columns.map((range) => cashOn(range.to)));
    const first = columns[0];

    return {
      currency: organisation.currency,
      columns,
      start,
      operating,
      investing,
      financing,
      net_change: netChange,
      // Cash in another currency, worth more or less at the end's rate than it was recorded at.
      exchange: end.map((value, column) => (value - (start[column] ?? 0) - (netChange[column] ?? 0)) || 0),
      end,
      recorded: first != null && await organisation.related("entries").where("date", ">=", first.from ?? first.to).where("date", "<=", first.to).exists(),
    };
  }

  // An account's class in the statement (P11): its override, or its sub-type's.
  private static classOf(account: Account): CashFlowClass {
    return account.cash_flow ?? AccountTypes.cashFlowBySubType(account.type, account.sub_type);
  }

  // Debits minus credits in the base currency, by account, over the lines that aren't cash or bank in an entry in a range
  // that has a cash or bank line, the opening entry left out.
  private static async moved(organisation: Organisation, cashIds: readonly number[], range: ReportColumn): Promise<Map<number, number>> {
    if(!cashIds.length)
      return new Map();

    const marks = cashIds.map(() => "?").join(", ");
    const sums = await EntryLine.query()
      .join("entries", "entries.id", "entry_lines.entry_id")
      .where("entry_lines.organisation_id", organisation.id)
      .where("entries.is_opening", 0)
      .where("entries.date", ">=", range.from ?? range.to)
      .where("entries.date", "<=", range.to)
      .whereNotIn("entry_lines.account_id", cashIds)
      .whereRaw(`exists (select 1 from entry_lines as cash_lines where cash_lines.entry_id = entry_lines.entry_id and cash_lines.account_id in (${marks}))`, cashIds)
      .groupBy("entry_lines.account_id")
      .selectRaw<{ account_id: number; net: string }>("entry_lines.account_id as account_id, sum(cast(entry_lines.base_debit as signed) - cast(entry_lines.base_credit as signed)) as net")
      .get();

    return new Map(sums.map((row) => [row.account_id, Number(row.net)]));
  }

  // The opening entry's day and the cash and bank it holds in the base currency, if there's one.
  private static async opening(organisation: Organisation, cashIds: readonly number[]): Promise<{ date: string; cash: number } | null> {
    const entry = await organisation.related("entries").where("is_opening", 1).first();

    if(!entry)
      return null;

    const lines = await EntryLine.where("entry_id", entry.id).whereIn("account_id", cashIds.length ? cashIds : [0]).get();

    return { date: entry.date, cash: lines.reduce((sum, line) => sum + line.base_debit - line.base_credit, 0) };
  }
}
