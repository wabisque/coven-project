import EntryLine from "#app/Models/EntryLine";
import type Organisation from "#app/Models/Organisation";
import type { ReportColumn } from "#app/Support/internal";

// The VAT summary for a period (P12; the stub's vatSummary()): each account under the Tax sub-type, what it collected (its
// credits) and paid (its debits: input tax, and payments to the tax office), and the net to pay (negative, to reclaim),
// per column, in the base currency; and their totals. A credit note's tax is netted off what its document's kind adds to —
// ours off Collected, a supplier's off Paid — as on a VAT return.
export default class VatSummary {
  static async of(organisation: Organisation, columns: readonly ReportColumn[]) {
    const accounts = (await organisation.related("accounts").where("sub_type", "Tax").get()).all();
    const sums = await Promise.all(columns.map((range) => VatSummary.sums(organisation, range)));
    const archived = accounts.filter((account) => account.archived).map((account) => account.id);
    // An archived account is there only if anything was ever recorded on it.
    const used = archived.length
      ? new Set((await EntryLine.query().where("organisation_id", organisation.id).whereIn("account_id", archived).groupBy("account_id").selectRaw<{ account_id: number }>("account_id").get()).map((row) => row.account_id))
      : new Set<number>();
    const rows = accounts
      .filter((account) => !account.archived || used.has(account.id))
      .sort((a, b) => (a.code ?? "").localeCompare(b.code ?? ""))
      .map((account) => {
        const collected = sums.map((sum) => sum.get(account.id)?.collected ?? 0);
        const paid = sums.map((sum) => sum.get(account.id)?.paid ?? 0);

        return { account_id: account.id, code: account.code, name: account.name, collected, paid, net: collected.map((value, column) => value - (paid[column] ?? 0)) };
      });
    const total = (part: "collected" | "paid" | "net") => columns.map((_, column) => rows.reduce((sum, row) => sum + (row[part][column] ?? 0), 0));
    const first = columns[0];

    return {
      currency: organisation.currency,
      columns,
      rows,
      totals: { collected: total("collected"), paid: total("paid"), net: total("net") },
      recorded: first != null && await organisation.related("entries").where("date", ">=", first.from ?? first.to).where("date", "<=", first.to).exists(),
    };
  }

  // Each account's credits and debits in the base currency over a range: a line is one or the other. A credit note's lines
  // are netted off what its document's kind adds to — an invoice's credit note off Collected, a bill's off Paid — and don't
  // count on the other side.
  private static async sums(organisation: Organisation, range: ReportColumn): Promise<Map<number, { collected: number; paid: number }>> {
    const sums = (select: string, only: string) => EntryLine.query()
      .join("entries", "entries.id", "entry_lines.entry_id")
      .join("accounts", "accounts.id", "entry_lines.account_id")
      .where("entry_lines.organisation_id", organisation.id)
      .where("accounts.sub_type", "Tax")
      .where("entries.date", ">=", range.from ?? range.to)
      .where("entries.date", "<=", range.to)
      .whereRaw(only)
      .groupBy("entry_lines.account_id")
      .selectRaw<{ account_id: number; collected: string; paid: string }>(`entry_lines.account_id as account_id, ${select}`)
      .get();
    const credit = (kind: string) => `entries.source_type = 'credit' and entries.source_id in (select id from credit_notes where kind = '${kind}')`;
    const plain = await sums("sum(entry_lines.base_credit) as collected, sum(entry_lines.base_debit) as paid", "(entries.source_type is null or entries.source_type <> 'credit')");
    const ours = await sums("sum(cast(entry_lines.base_credit as signed) - cast(entry_lines.base_debit as signed)) as collected, 0 as paid", credit("invoice"));
    const theirs = await sums("0 as collected, sum(cast(entry_lines.base_debit as signed) - cast(entry_lines.base_credit as signed)) as paid", credit("bill"));
    const found = new Map<number, { collected: number; paid: number }>();

    for(const row of [...plain, ...ours, ...theirs]) {
      const kept = found.get(row.account_id) ?? { collected: 0, paid: 0 };

      found.set(row.account_id, { collected: kept.collected + Number(row.collected), paid: kept.paid + Number(row.paid) });
    }

    return found;
  }
}
