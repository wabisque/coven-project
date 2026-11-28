import { DB, HttpError, QueryError, ValidationError } from "@hex-js/hex";
import Account from "#app/Models/Account";
import Contact from "#app/Models/Contact";
import Entry from "#app/Models/Entry";
import EntryLine from "#app/Models/EntryLine";
import type Organisation from "#app/Models/Organisation";
import type User from "#app/Models/User";
import BookNumbers from "#app/Support/BookNumbers";
import type { CheckedEntry, CheckedLine, EntryInput, EntryLineInput } from "#app/Support/internal";

// The largest amount a line may hold, in minor units: far past what a business records, far under what a number holds.
const MOST = 1e12;

// Recording in the journal (T1–T5, T10): what's refused in an entry, and keeping it. The rules are the stub's, in its
// words, each on the field it's about — "description", "date", "reference", "lines", "rate" or "balance".
export default class Journal {
  // Whether a day is in the locked period (S7): on or before the lock date.
  static isLocked(organisation: Organisation, date: string): boolean {
    return organisation.lock_date !== null && date <= organisation.lock_date;
  }

  // Whether text is a day, "2026-11-02", that exists.
  static isDay(text: unknown): text is string {
    return typeof text == "string" && /^\d{4}-\d{2}-\d{2}$/.test(text) && new Date(`${text}T00:00:00Z`).toISOString().slice(0, 10) == text;
  }

  // A line's amount in the base currency, signed (debit minus credit): as it is, or at the entry's rate on an account in
  // another currency (T4).
  static baseAmount(base: string, account: Pick<Account, "currency">, rate: number | null, amount: number): number {
    return account.currency != base && rate ? Math.round(amount * rate) : amount;
  }

  // Refuses an entry in the locked period from changing or going (S7).
  static requireUnlocked(organisation: Organisation, entry: Entry, doing: string): void {
    if(Journal.isLocked(organisation, entry.date))
      throw new HttpError(422, `The books are locked up to ${organisation.lock_date}, so this entry can't be ${doing}.`);
  }

  // Refuses one a document made (I5, I7, I1): it changes through the document.
  static requireNoSource(entry: Entry): void {
    if(entry.madeByDocument)
      throw new HttpError(422, `A ${entry.source_type} made this entry: change it there.`);
  }

  // What's refused in an entry as the journal form sends it, on the field it's about; the entry as it's kept otherwise.
  // `existing` is the entry being changed, whose own reference isn't a clash and whose archived accounts and contacts
  // it may keep.
  static async check(organisation: Organisation, input: EntryInput, existing: Entry | null): Promise<CheckedEntry> {
    const description = input.description.trim();
    const reference = input.reference.trim();
    const opening = existing?.is_opening ?? false;
    const booksStart = await BookNumbers.booksStart(organisation);

    if(!description)
      throw invalid("description", "Describe what the entry is for.");

    if(!Journal.isDay(input.date))
      throw invalid("date", "Enter the entry's date.");

    if(!opening && booksStart && input.date < booksStart)
      throw invalid("date", `Entries can't be dated before your books start (${booksStart}).`);

    if(Journal.isLocked(organisation, input.date))
      throw invalid("date", `The books are locked up to ${organisation.lock_date}: choose a later day.`);

    if(!reference)
      throw invalid("reference", "Enter a reference.");

    const clash = await organisation.related("entries").where("id", "!=", existing?.id ?? 0).where("reference", reference).first();

    if(clash)
      throw invalid("reference", `${clash.reference} is already used by “${clash.description}”.`);

    const lines = input.lines.filter((line) => line.debit || line.credit || line.account_id);

    if(lines.length < 2)
      throw invalid("lines", "An entry needs at least two lines.");

    const accounts = await organisation.related("accounts").whereIn("id", lines.flatMap((line) => line.account_id ?? [])).get();
    const contacts = await organisation.related("contacts").whereIn("id", lines.flatMap((line) => line.contact_id ?? [])).get();
    const before = existing ? await existing.related("lines").get() : [];
    let other: string | null = null;

    for(const line of lines) {
      const account = accounts.find((one) => one.id == line.account_id);

      if(!account)
        throw invalid("lines", "Choose an account for each line.");

      if(account.archived && !before.some((old) => old.account_id == account.id))
        throw invalid("lines", `${account.name} is archived; restore it to record on it.`);

      if(!Number.isInteger(line.debit) || !Number.isInteger(line.credit) || line.debit < 0 || line.credit < 0 || line.debit > MOST || line.credit > MOST || (line.debit > 0) == (line.credit > 0))
        throw invalid("lines", "Each line needs a debit or a credit.");

      if(Journal.isParty(account))
        Journal.checkParty(line, account, input.date, contacts, before.some((old) => old.contact_id == line.contact_id));

      if(account.currency != organisation.currency) {
        if(other && other != account.currency)
          throw invalid("lines", "An entry can have lines in one other currency at most.");

        other = account.currency;
      }
    }

    if(other && !(input.rate && input.rate > 0))
      throw invalid("rate", `Enter the rate for ${other}.`);

    const rate = other ? input.rate : null;
    const kept = lines.map((line): CheckedLine => {
      const account = accounts.find((one) => one.id == line.account_id) as Account;
      const base = Journal.baseAmount(organisation.currency, account, rate, line.debit - line.credit);
      const party = Journal.isParty(account);

      return {
        account_id: account.id,
        memo: line.memo.trim(),
        debit: line.debit,
        credit: line.credit,
        base_debit: Math.max(base, 0),
        base_credit: Math.max(-base, 0),
        contact_id: party ? line.contact_id : null,
        due_date: party && Journal.isCharge(account, line) ? line.due_date : null,
      };
    });
    const difference = kept.reduce((sum, line) => sum + line.base_debit - line.base_credit, 0);

    if(difference != 0)
      throw invalid("balance", `Debits and credits differ by ${(Math.abs(difference) / 100).toFixed(2)}.`);

    return { date: input.date, reference, description, rate, lines: kept };
  }

  // Whether an account's lines name a contact (K4): those on Receivables and Payables.
  static isParty(account: Pick<Account, "sub_type">): boolean {
    return account.sub_type == "Receivables" || account.sub_type == "Payables";
  }

  // Whether a line on a party account is a charge — owed by a customer (a debit on Receivables) or to a supplier (a
  // credit on Payables) — rather than a payment.
  static isCharge(account: Pick<Account, "sub_type">, line: Pick<EntryLineInput, "debit" | "credit">): boolean {
    return account.sub_type == "Receivables" ? line.debit > 0 : line.credit > 0;
  }

  // What's refused in a line on a party account (K4): no contact, an archived one (unless it's already on the entry), the
  // wrong kind (a supplier on Receivables, a customer on Payables), or a charge with no due date, or due before the entry's
  // date.
  private static checkParty(line: EntryLineInput, account: Account, date: string, contacts: readonly Contact[], already: boolean): void {
    const contact = contacts.find((one) => one.id == line.contact_id);
    const receivable = account.sub_type == "Receivables";

    if(!contact)
      throw invalid("lines", `Choose ${receivable ? "the customer" : "the supplier"} for the ${account.name} line.`);

    if(contact.archived && !already)
      throw invalid("lines", `${contact.name} is archived; restore them to record with them.`);

    if(contact.kind == (receivable ? "supplier" : "customer"))
      throw invalid("lines", `${contact.name} is a ${contact.kind}: the ${account.name} line needs a ${receivable ? "customer" : "supplier"}.`);

    if(!Journal.isCharge(account, line))
      return;

    if(!Journal.isDay(line.due_date))
      throw invalid("lines", `Enter when the ${account.name} line is due.`);

    if(line.due_date < date)
      throw invalid("lines", `The ${account.name} line can't be due before the entry's date.`);
  }

  // Keeps a checked entry — new, or in place of `existing`, its lines rewritten — in one transaction, and moves the
  // journal's next number past it. A reference someone else took first is refused as any clash is.
  static async save(organisation: Organisation, user: User, checked: CheckedEntry, existing: Entry | null, extra: { is_opening?: boolean; source?: { type: string; id: number } } = {}): Promise<Entry> {
    const entry = await DB.transaction(async () => {
      const { lines, ...own } = checked;
      let kept = existing;

      if(kept) {
        await kept.update({ ...own, changed_by: user.id, changed_at: new Date() });
        await EntryLine.where("entry_id", kept.id).delete();
      } else
        kept = await Entry.create({ ...own, organisation_id: organisation.id, is_opening: extra.is_opening ?? false, source_type: extra.source?.type ?? null, source_id: extra.source?.id ?? null, recorded_by: user.id });

      await EntryLine.query().insert(lines.map((line) => ({ ...line, entry_id: (kept as Entry).id, organisation_id: organisation.id })));

      return kept;
    }).catch((error: unknown) => {
      throw error instanceof QueryError && error.code == "ER_DUP_ENTRY" ? invalid("reference", `${checked.reference} is already used by another entry.`) : error;
    });

    await BookNumbers.advance(organisation, checked.reference);

    return entry.refresh();
  }
}

function invalid(field: string, message: string) {
  return new ValidationError({ [field]: [message] });
}
