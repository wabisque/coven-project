import type Entry from "#app/Models/Entry";
import type Organisation from "#app/Models/Organisation";
import Balances from "#app/Support/Balances";
import ReportPeriods from "#app/Support/ReportPeriods";

// What the dashboard shows (D1–D8; the stub's dashboard()): cash and bank, income, expenses and profit for a month, quarter
// or fiscal year so far, each with how much it changed from the stretch before; six months' income and expenses; what's owed
// each way; the latest entries; and what the checklist asks about the books (G10, T9). In the base currency's minor units.
export default class Dashboard {
  static async of(organisation: Organisation, period: "month" | "quarter" | "year", today: string) {
    const range = ReportPeriods.dashboard(period, today, organisation.fiscal_year_start);
    const accounts = (await organisation.related("accounts").get()).all();
    const cash = accounts.filter((account) => account.sub_type == "Cash and bank");
    const typeIds = (type: string) => accounts.filter((account) => account.type == type).map((account) => account.id);
    const incomeIds = typeIds("income");
    const expenseIds = typeIds("expense");
    const total = (sums: Map<number, number>, ids: readonly number[]) => ids.reduce((sum, id) => sum + (sums.get(id) ?? 0), 0);
    const cashOn = async (day: string) => {
      const standing = await Balances.of(organisation, cash, day);

      return cash.reduce((sum, account) => sum + (standing.get(account.id)?.base_balance ?? 0), 0);
    };
    // Income and expenses over a range, positive: income is credits, expenses debits.
    const over = async (from: string, to: string) => {
      const sums = await Balances.net(organisation, from, to);

      return { income: -total(sums, incomeIds) || 0, expenses: total(sums, expenseIds) };
    };
    const now = await over(range.from, range.to);
    const before = await over(range.previous_from, range.previous_to);
    const figure = (amount: number, previous: number) => ({ amount, change: previous ? Math.round((amount - previous) / Math.abs(previous) * 1000) / 10 : null });
    const owed = async (code: string) => {
      const ids = accounts.filter((account) => account.code == code).map((account) => account.id);

      return Math.abs(total(await Balances.net(organisation, null, today), ids));
    };
    const months = [];

    for(const { month, from, to } of ReportPeriods.lastMonths(today, 6))
      months.push({ month, ...await over(from, to) });

    const recent = await organisation.related("entries").with("lines.account").orderBy("date", "desc").orderBy("id", "desc").limit(5).get();

    return {
      currency: organisation.currency,
      figures: {
        cash: figure(await cashOn(range.to), await cashOn(range.previous_to)),
        income: figure(now.income, before.income),
        expenses: figure(now.expenses, before.expenses),
        profit: figure(now.income - now.expenses, before.income - before.expenses),
      },
      months,
      owed: { receivable: await owed("1100"), payable: await owed("2000") },
      recent: recent.map((entry) => Dashboard.summary(entry)).all(),
      entry_count: await organisation.related("entries").where("is_opening", 0).count(),
      opening_entered: await organisation.related("entries").where("is_opening", 1).exists(),
      chart_reviewed: organisation.chart_reviewed_at != null,
    };
  }

  // An entry as the dashboard lists it (D8): when, its reference and description, the account it mainly touches — the one
  // that isn't cash or bank, with the largest amount — and its amount, negative for money going out.
  private static summary(entry: Entry & { readonly lines: readonly { account_id: number; base_debit: number; base_credit: number; account: { name: string; sub_type: string } | null }[] }) {
    const lines = [...entry.lines].map((line) => ({ line, base: line.base_debit - line.base_credit, cash: line.account?.sub_type == "Cash and bank" }));
    const main = lines.filter(({ cash }) => !cash).sort((a, b) => Math.abs(b.base) - Math.abs(a.base))[0] ?? lines[0];
    const total = lines.reduce((sum, { base }) => sum + Math.max(base, 0), 0);
    const moved = lines.filter(({ cash }) => cash).reduce((sum, { base }) => sum + base, 0);

    return { id: entry.id, date: entry.date, reference: entry.reference, description: entry.description, account: main?.line.account?.name ?? "", amount: moved < 0 ? -total : total };
  }
}
