import { JsonResource } from "@hex-js/hex";
import EntryResource from "#app/Http/Resources/EntryResource";
import type Account from "#app/Models/Account";
import type Contact from "#app/Models/Contact";
import type Entry from "#app/Models/Entry";
import type EntryLine from "#app/Models/EntryLine";
import type Organisation from "#app/Models/Organisation";
import type User from "#app/Models/User";
import Journal from "#app/Support/Journal";

type Line = EntryLine & { readonly account: Account | null; readonly contact: Contact | null };
type Loaded = Entry & { readonly organisation: Organisation | null; readonly lines: readonly Line[]; readonly recorder: User | null; readonly changer: User | null };

// One entry as its page shows it (T7): each line with its account and contact and its amounts in the base currency too,
// the totals in the base currency, the other currency its rate is for, and whether the lock date closes it (S7).
export default class EntryDetailResource extends JsonResource<Loaded> {
  override toArray() {
    const entry = this.resource;
    const organisation = entry.organisation;

    if(!organisation)
      throw new Error("An entry's detail needs its organisation loaded.");

    const lines = [...entry.lines].sort((a, b) => a.id - b.id);

    return {
      currency: organisation.currency,
      entry: new EntryResource(entry),
      lines: lines.map((line) => ({
        account: line.account ? { id: line.account.id, code: line.account.code, name: line.account.name, currency: line.account.currency } : null,
        contact: line.contact ? { id: line.contact.id, name: line.contact.name } : null,
        due_date: line.due_date,
        memo: line.memo,
        debit: line.debit,
        credit: line.credit,
        base_debit: line.base_debit,
        base_credit: line.base_credit,
      })),
      totals: { debit: lines.reduce((sum, line) => sum + line.base_debit, 0), credit: lines.reduce((sum, line) => sum + line.base_credit, 0) },
      rate_currency: entry.rate ? lines.find((line) => line.account && line.account.currency != organisation.currency)?.account?.currency ?? null : null,
      lock_date: organisation.lock_date,
      locked: Journal.isLocked(organisation, entry.date),
    };
  }
}
