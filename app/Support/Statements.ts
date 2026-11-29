import type Account from "#app/Models/Account";
import EntryLine from "#app/Models/EntryLine";
import type Organisation from "#app/Models/Organisation";
import AccountTypes from "#app/Support/AccountTypes";
import Balances from "#app/Support/Balances";
import ReportPeriods from "#app/Support/ReportPeriods";
import type { AccountType, ReportColumn, StatementGroup, StatementRow, StatementSection } from "#app/Support/internal";

// The financial statements (P1–P10), worked out from the entries: profit and loss, the balance sheet, the trial balance and
// the general ledger — the stub's profitAndLoss(), balanceSheet(), trialBalance() and generalLedger(). Every figure is in
// the base currency's minor units, as the lines keep them, so a report is a few grouped sums and no more. An account in
// another currency is worth its balance at the latest rate on the day (G7), and what that adds to or takes from what it was
// recorded at is the unrealised exchange gain or loss (P10), a row of its own where it's part of the profit.
export default class Statements {
  // Profit and loss over a period, and the one it's compared with (P1, P4): income, cost of sales, gross profit, expenses
  // and net profit; and whether anything was recorded in the first (P15).
  static async profitAndLoss(organisation: Organisation, columns: readonly ReportColumn[]) {
    const accounts = await Statements.accounts(organisation);
    const width = columns.length;
    const sums = await Promise.all(columns.map((range) => Balances.net(organisation, range.from, range.to)));
    const amount = (sign: number) => (account: Account, column: number) => (sign * (sums[column]?.get(account.id) ?? 0)) || 0;
    const revalued = Statements.revaluations(organisation, accounts);
    const gains = await Promise.all(columns.map(async (range) => await revalued(range.to) - await revalued(ReportPeriods.dayBefore(range.from ?? range.to))));
    const gain = gains.some(Boolean) ? (gains[0] ?? 0) >= 0 ? "income" : "expense" : null;
    const worked: StatementRow = { account_id: null, code: null, name: gain == "expense" ? "Unrealised exchange loss" : "Unrealised exchange gain", amounts: gains.map((value) => (gain == "expense" ? -value : value) || 0) };
    const groups = (type: AccountType, subTypes: readonly string[], other: string) => subTypes.map((subType) => ({
      label: subType,
      rows: [...Statements.rows(accounts, type, subType, amount(type == "income" ? -1 : 1), width), ...gain == type && subType == other ? [worked] : []],
    }));
    const expenseTypes = AccountTypes.subTypes("expense");
    const income = Statements.section("Income", groups("income", AccountTypes.subTypes("income"), "Other income"), width);
    const costOfSales = Statements.section("Cost of sales", groups("expense", expenseTypes.filter((subType) => subType == "Cost of sales"), ""), width);
    const expenses = Statements.section("Expenses", groups("expense", expenseTypes.filter((subType) => subType != "Cost of sales"), "Other expenses"), width);
    const grossProfit = Statements.minus(income.totals, costOfSales.totals);
    const first = columns[0];

    return {
      currency: organisation.currency,
      columns,
      income,
      cost_of_sales: costOfSales,
      expenses,
      gross_profit: grossProfit,
      net_profit: Statements.minus(grossProfit, expenses.totals),
      recorded: first != null && await Statements.recordedBetween(organisation, first.from, first.to, true),
    };
  }

  // The balance sheet on a day, and the one it's compared with (P1, P4): assets, liabilities and equity — with the profit
  // before this fiscal year folded into retained earnings and this year's as current year earnings (P9), each with the
  // unrealised exchange gain over it (P10) — and liabilities and equity together, which equal the assets.
  static async balanceSheet(organisation: Organisation, days: readonly string[]) {
    const accounts = await Statements.accounts(organisation);
    const width = days.length;
    const standing = await Promise.all(days.map((day) => Balances.of(organisation, accounts, day)));
    const amount = (account: Account, column: number) => standing[column]?.get(account.id)?.base_balance ?? 0;
    const groups = (type: AccountType): { label: string; rows: StatementRow[] }[] => AccountTypes.subTypes(type).map((subType) => ({ label: subType, rows: Statements.rows(accounts, type, subType, amount, width) }));
    const { earlier, current } = await Statements.earnings(organisation, accounts, days);
    const equityGroups = groups("equity").map((group) => group.label == "Retained earnings" && earlier.some(Boolean)
      ? { ...group, rows: [...group.rows, { account_id: null, code: null, name: "Earlier years' earnings", amounts: earlier }] }
      : group);
    const assets = Statements.section("Assets", groups("asset"), width);
    const liabilities = Statements.section("Liabilities", groups("liability"), width);
    const equity = Statements.section("Equity", [...equityGroups, { label: "Current year earnings", rows: [{ account_id: null, code: null, name: "Current year earnings", amounts: current }] }], width);

    return {
      currency: organisation.currency,
      columns: days.map((day): ReportColumn => ({ from: null, to: day })),
      assets,
      liabilities,
      equity,
      liabilities_and_equity: Statements.plus(liabilities.totals, equity.totals),
      recorded: await Statements.recordedBetween(organisation, null, days[0] ?? "", false),
    };
  }

  // The trial balance on a day, and the one it's compared with (P1): each account's balance as a debit or a credit, an
  // account in another currency at the rate then (P10). Income and expenses are since the fiscal year started; what came
  // before is "Earlier years' earnings", and the unrealised exchange gain over the year a line of its own, so debits equal
  // credits.
  static async trialBalance(organisation: Organisation, days: readonly string[]) {
    const accounts = await Statements.accounts(organisation);
    const starts = days.map((day) => ReportPeriods.fiscalYearStart(day, organisation.fiscal_year_start));
    const standing = await Promise.all(days.map((day) => Balances.of(organisation, accounts, day)));
    const since = await Promise.all(days.map((day, column) => Balances.net(organisation, starts[column] ?? null, day)));
    // Debit minus credit on each day: a balance-sheet account's whole balance (at the rate then), an income or expense
    // account's since the fiscal year started.
    const balance = (account: Account) => days.map((_, column) => account.type == "income" || account.type == "expense"
      ? since[column]?.get(account.id) ?? 0
      : Statements.sign(account) * (standing[column]?.get(account.id)?.base_balance ?? 0));
    const { earlier } = await Statements.earnings(organisation, accounts, days);
    const gains = await Statements.gains(organisation, accounts, days, starts);
    const rows: TrialRow[] = [];
    const worked = (name: string, type: AccountType, subType: string, amounts: readonly number[]) => {
      if(amounts.some(Boolean))
        rows.push({ account_id: null, code: null, name, type, sub_type: subType, ...Statements.sides(amounts) });
    };

    for(const type of AccountTypes.order) {
      for(const account of Statements.inCodeOrder(accounts.filter((one) => one.type == type))) {
        const amounts = balance(account);

        if(!account.archived || amounts.some(Boolean))
          rows.push({ account_id: account.id, code: account.code, name: account.name, type, sub_type: account.sub_type, ...Statements.sides(amounts) });
      }

      // Profit before the fiscal year, and the unrealised exchange gain over it, as lines of their own.
      if(type == "equity")
        worked("Earlier years' earnings", "equity", "Retained earnings", earlier.map((value) => -value));

      if(type == "income")
        worked((gains[0] ?? 0) < 0 ? "Unrealised exchange loss" : "Unrealised exchange gain", "income", "Other income", gains.map((gain) => -gain));
    }

    const total = (side: "debit" | "credit") => days.map((_, column) => rows.reduce((sum, row) => sum + (row[side][column] ?? 0), 0));

    return {
      currency: organisation.currency,
      columns: days.map((day): ReportColumn => ({ from: null, to: day })),
      rows,
      totals: { debit: total("debit"), credit: total("credit") },
      recorded: await Statements.recordedBetween(organisation, null, days[0] ?? "", false),
    };
  }

  // The general ledger for a period (P1): each account with a balance or lines in it, or just the one asked for, in code
  // order — its balance before the period, every line in it, oldest first, with the balance after each, and its balance at
  // the end, all in the account's own currency and on its type's normal side (G8). Income and expenses start from the fiscal
  // year's start.
  static async generalLedger(organisation: Organisation, range: ReportColumn, only: Account | null, paging: { page: number; size: number } | null = null) {
    const accounts = await Statements.accounts(organisation);
    const from = range.from ?? range.to;
    const before = ReportPeriods.dayBefore(from);
    const yearStart = ReportPeriods.fiscalYearStart(from, organisation.fiscal_year_start);
    const everBefore = await Balances.net(organisation, null, before, true);
    const yearBefore = await Balances.net(organisation, yearStart, before, true);
    const query = EntryLine.query()
      .join("entries", "entries.id", "entry_lines.entry_id")
      .where("entry_lines.organisation_id", organisation.id)
      .where("entries.date", ">=", from)
      .where("entries.date", "<=", range.to);

    if(only)
      query.where("entry_lines.account_id", only.id);

    const within = await query
      .orderBy("entries.date")
      .orderBy("entries.id")
      .orderBy("entry_lines.id")
      .selectRaw<LedgerRow>("entry_lines.account_id as account_id, entry_lines.entry_id as entry_id, entries.date as date, entries.reference as reference, entries.description as description, "
        + "entry_lines.memo as memo, entry_lines.debit as debit, entry_lines.credit as credit")
      .get();
    const byAccount = new Map<number, LedgerRow[]>();

    for(const row of within)
      byAccount.set(row.account_id, [...byAccount.get(row.account_id) ?? [], row]);

    const ledger = [];

    for(const account of Statements.inCodeOrder(only ? [only] : accounts)) {
      const sign = Statements.sign(account);
      // Income and expenses start from the fiscal year's start; the rest from the books' start.
      const opening = (sign * ((account.type == "income" || account.type == "expense" ? yearBefore : everBefore).get(account.id) ?? 0)) || 0;
      let balance = opening;
      const lines = (byAccount.get(account.id) ?? []).map((row) => {
        balance += sign * (row.debit - row.credit);

        return { entry_id: row.entry_id, date: row.date, reference: row.reference, description: row.description, memo: row.memo ?? "", debit: row.debit, credit: row.credit, balance };
      });

      if(lines.length || opening || only)
        ledger.push({
          account_id: account.id,
          code: account.code,
          name: account.name,
          currency: account.currency,
          opening,
          lines,
          debit: lines.reduce((sum, line) => sum + line.debit, 0),
          credit: lines.reduce((sum, line) => sum + line.credit, 0),
          closing: balance,
        });
    }

    return {
      currency: organisation.currency,
      columns: [range],
      ...Statements.paged(ledger, paging),
      recorded: await Statements.recordedBetween(organisation, from, range.to, false),
    };
  }

  // The ledger's accounts, whole, or one page of its lines (a year of a busy business is tens of thousands, too many for a screen
  // and a few megabytes to send): pages of `size` lines run on through the accounts in order, so a page may open in the middle of an
  // account's lines and end in the middle of another's. Each account then still says what's true of all of it — its opening
  // balance, totals and closing balance, and each line's balance after it — with `line_count` its lines in all and `offset` where its
  // lines on the page begin, so the page can say when it's showing the start of an account and when the end. An account with
  // a balance and no lines takes the place of a line. Unpaged, every account's lines are all there (`paging` null), as a file made of
  // the ledger needs.
  private static paged<TAccount extends { lines: readonly unknown[] }>(ledger: readonly TAccount[], paging: { page: number; size: number } | null) {
    if(!paging)
      return { accounts: ledger.map((account) => ({ ...account, line_count: account.lines.length, offset: 0 })), paging: null };

    const slots = ledger.reduce((sum, account) => sum + Math.max(1, account.lines.length), 0);
    const pages = Math.max(1, Math.ceil(slots / paging.size));
    const page = Math.min(Math.max(1, paging.page), pages);
    const from = (page - 1) * paging.size;
    const to = page * paging.size;
    const accounts = [];
    let position = 0;

    for(const account of ledger) {
      const size = Math.max(1, account.lines.length);
      const first = Math.max(from, position) - position;
      const last = Math.min(to, position + size) - position;

      position += size;

      if(last > first)
        accounts.push({ ...account, lines: account.lines.slice(first, last), line_count: account.lines.length, offset: first });
    }

    return { accounts, paging: { page, page_size: paging.size, total: ledger.reduce((sum, account) => sum + account.lines.length, 0), pages } };
  }

  // An organisation's accounts, as the reports read them.
  private static async accounts(organisation: Organisation): Promise<Account[]> {
    return (await organisation.related("accounts").get()).all();
  }

  // Whether an account's type is on the debit side (assets, expenses: 1) or the credit side (the rest: -1), G8.
  private static sign(account: Account): number {
    return account.type == "asset" || account.type == "expense" ? 1 : -1;
  }

  private static inCodeOrder(accounts: readonly Account[]): Account[] {
    return [...accounts].sort((a, b) => (a.code ?? "").localeCompare(b.code ?? ""));
  }

  // What the accounts in other currencies are worth over what they were recorded at on a day (P10), asked once for each.
  private static revaluations(organisation: Organisation, accounts: readonly Account[]): (day: string) => Promise<number> {
    const asked = new Map<string, Promise<number>>();

    return (day) => {
      if(!asked.has(day))
        asked.set(day, Balances.revaluation(organisation, accounts, day));

      return asked.get(day) as Promise<number>;
    };
  }

  // The unrealised exchange gain over each fiscal year to a day: how much more the accounts in other currencies are worth
  // at its end than the day before it starts, beyond what was recorded.
  private static async gains(organisation: Organisation, accounts: readonly Account[], days: readonly string[], starts: readonly string[]): Promise<number[]> {
    const revalued = Statements.revaluations(organisation, accounts);

    return Promise.all(days.map(async (day, column) => await revalued(day) - await revalued(ReportPeriods.dayBefore(starts[column] ?? day))));
  }

  // Profit before each day's fiscal year, which folds into retained earnings, and this year's up to the day (P9), each
  // with the unrealised exchange gain over it (P10).
  private static async earnings(organisation: Organisation, accounts: readonly Account[], days: readonly string[]) {
    const starts = days.map((day) => ReportPeriods.fiscalYearStart(day, organisation.fiscal_year_start));
    const revalued = Statements.revaluations(organisation, accounts);
    const profit = (sums: Map<number, number>) => -accounts.filter((account) => account.type == "income" || account.type == "expense").reduce((sum, account) => sum + (sums.get(account.id) ?? 0), 0);
    const earlier = await Promise.all(days.map(async (_, column) => {
      const before = ReportPeriods.dayBefore(starts[column] ?? "");

      return (profit(await Balances.net(organisation, null, before)) + await revalued(before)) || 0;
    }));
    const current = await Promise.all(days.map(async (day, column) => {
      const start = starts[column] ?? day;

      return (profit(await Balances.net(organisation, start, day)) + await revalued(day) - await revalued(ReportPeriods.dayBefore(start))) || 0;
    }));

    return { earlier, current };
  }

  // The rows of a type's accounts under a sub-type, in code order, each with its amount in each column. An archived account
  // with nothing in any column is left out.
  private static rows(accounts: readonly Account[], type: AccountType, subType: string, amount: (account: Account, column: number) => number, width: number): StatementRow[] {
    return Statements.inCodeOrder(accounts.filter((account) => account.type == type && account.sub_type == subType))
      .map((account) => ({ account, amounts: Array.from({ length: width }, (_, column) => amount(account, column)) }))
      .filter(({ account, amounts }) => !account.archived || amounts.some(Boolean))
      .map(({ account, amounts }) => ({ account_id: account.id, code: account.code, name: account.name, amounts }));
  }

  // A section of a statement: its sub-types' groups (in the type's order, empty ones left out), each with its rows and
  // totals, and the section's totals.
  private static section(label: string, groups: readonly { label: string; rows: StatementRow[] }[], width: number): StatementSection {
    const sum = (rows: readonly StatementRow[]) => Array.from({ length: width }, (_, index) => rows.reduce((total, row) => total + (row.amounts[index] ?? 0), 0));
    const built: StatementGroup[] = groups.filter((group) => group.rows.length).map((group) => ({ label: group.label, rows: group.rows, totals: sum(group.rows) }));

    return { label, groups: built, totals: sum(built.flatMap((group) => group.rows)) };
  }

  private static plus(a: readonly number[], b: readonly number[]): number[] {
    return a.map((value, index) => value + (b[index] ?? 0));
  }

  private static minus(a: readonly number[], b: readonly number[]): number[] {
    return a.map((value, index) => value - (b[index] ?? 0));
  }

  // A balance on a day as a trial balance shows it: a debit (positive, debit minus credit) or a credit.
  private static sides(amounts: readonly number[]) {
    return { debit: amounts.map((amount) => Math.max(amount, 0)), credit: amounts.map((amount) => Math.max(-amount, 0)) };
  }

  // Whether any entry is dated in a range (either end open); with `leavingOutOpening`, not the opening one — the books
  // starting isn't something recorded in a period.
  private static async recordedBetween(organisation: Organisation, from: string | null, to: string, leavingOutOpening: boolean): Promise<boolean> {
    const query = organisation.related("entries").where("date", "<=", to);

    if(from)
      query.where("date", ">=", from);

    if(leavingOutOpening)
      query.where("is_opening", 0);

    return query.exists();
  }
}

// A row of the trial balance: an account's balance on each day as a debit or a credit, or a worked-out line with none.
interface TrialRow {
  account_id: number | null;
  code: string | null;
  name: string;
  type: AccountType;
  sub_type: string;
  debit: number[];
  credit: number[];
}

// A line of the general ledger as the query reads it.
type LedgerRow = {
  account_id: number;
  entry_id: number;
  date: string;
  reference: string;
  description: string;
  memo: string | null;
  debit: number;
  credit: number;
};
