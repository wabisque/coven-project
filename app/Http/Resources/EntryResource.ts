import { JsonResource } from "@hex-js/hex";
import type Entry from "#app/Models/Entry";
import type EntryLine from "#app/Models/EntryLine";
import type User from "#app/Models/User";

type Loaded = Entry & { readonly lines: readonly EntryLine[]; readonly recorder: User | null; readonly changer: User | null };

// A journal entry (T1–T5), as the journal form and its list read it: its lines in their accounts' own currencies' minor
// units, the rate for the one other currency they may be in (T4), whether it holds the opening balances (T9), who
// recorded it and last changed it, and when (a name is read as it stands). `source` is the document that made it, if one
// did (I5).
export default class EntryResource extends JsonResource<Loaded> {
  override async toArray() {
    const entry = this.resource;

    return {
      id: entry.id,
      date: entry.date,
      reference: entry.reference,
      description: entry.description,
      lines: [...entry.lines].sort((a, b) => a.id - b.id).map((line) => ({
        account_id: line.account_id,
        memo: line.memo,
        debit: line.debit,
        credit: line.credit,
        contact_id: line.contact_id,
        due_date: line.due_date,
      })),
      rate: entry.rate,
      opening: entry.is_opening,
      recorded_by: entry.recorder?.name ?? "Someone who has since left",
      recorded_at: entry.created_at,
      changed_by: entry.changed_by === null ? null : entry.changer?.name ?? "Someone who has since left",
      changed_at: entry.changed_at,
      source: await entry.source(),
    };
  }
}
