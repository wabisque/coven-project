import type Organisation from "#app/Models/Organisation";
import type User from "#app/Models/User";
import BookNumbers from "#app/Support/BookNumbers";
import Documents from "#app/Support/Documents";
import Journal from "#app/Support/Journal";
import Payments from "#app/Support/Payments";
import type { DocumentInput } from "#app/Support/internal";
import SampleYear from "#database/samples/SampleYear";
import type { SampleDocument, SampleEntry } from "#database/samples/internal";

// Books the sample year (SampleYear) into an organisation, as people would have recorded it, through the same code Ledger's
// pages use, so what's kept obeys the same rules: the journal entries, the invoices issued and numbered INV-0001 on in date
// order (the voided one voided, the waiting one left a draft), Tema Supplies' bills entered under their numbers, and each
// month's payment recorded on its invoice. The organisation needs its chart, rates and contacts (StarterBooks), and its people
// by name as `people`.
export default class SampleBooks {
  static async book(organisation: Organisation, people: Readonly<Record<string, User>>): Promise<void> {
    const year = SampleYear.generate();

    // As it's kept, with the books' settings its columns default to.
    await organisation.refresh();

    // The delivery van is archived now (sold in March) but was in use when the year began, and the sale is an entry on it:
    // archived accounts take no new entries, so it's restored while the year is booked.
    const archived = (await organisation.related("accounts").where("archived", 1).get()).all();

    for(const account of archived)
      await account.update({ archived: false });

    const accounts = new Map((await organisation.related("accounts").get()).all().map((account) => [account.code ?? "", account.id] as const));
    const contacts = new Map((await organisation.related("contacts").get()).all().map((contact) => [contact.name, contact.id] as const));
    const rates = new Map((await organisation.related("taxRates").get()).all().map((rate) => [rate.name, rate.id] as const));
    const person = (name: string) => people[name] as User;
    const account = (code: string) => accounts.get(code) ?? 0;
    // What happens on each day, journal entries first as they were: an entry, or an invoice or bill going in.
    const items = [
      ...year.entries.map((entry) => ({ date: entry.date, entry, document: null as number | null })),
      ...year.invoices.flatMap((document, index) => document.issued ? [{ date: document.date, entry: null as SampleEntry | null, document: index }] : []),
    ].sort((a, b) => a.date.localeCompare(b.date));
    // The documents made, by their place in the sample's list.
    const made = new Map<number, number>();

    for(const item of items) {
      if(item.entry)
        await SampleBooks.record(organisation, person(item.entry.recordedBy), item.entry, account, contacts, made);
      else if(item.document !== null)
        made.set(item.document, await SampleBooks.issue(organisation, person((year.invoices[item.document] as SampleDocument).recordedBy), year.invoices[item.document] as SampleDocument, account, contacts, rates));
    }

    // A draft waits, not in the books.
    for(const document of year.invoices) {
      if(!document.issued)
        await Documents.create(organisation, person(document.recordedBy), document.kind, SampleBooks.input(document, account, contacts, rates));
    }

    for(const account of archived)
      await account.update({ archived: true });
  }

  // One journal entry: the opening balances the books start with, a payment recorded on one of the sample's invoices, or an
  // entry as the journal form would take it.
  private static async record(organisation: Organisation, user: User, sample: SampleEntry, account: (code: string) => number, contacts: ReadonlyMap<string, number>, made: ReadonlyMap<number, number>): Promise<void> {
    if(sample.pays !== null && made.has(sample.pays)) {
      const document = await Documents.find(organisation, "invoice", made.get(sample.pays) as number);
      const paid = sample.lines.find(([, debit]) => debit > 0);

      await Payments.record(organisation, user, "invoice", document, { date: sample.date, amount: paid?.[1] ?? 0, account_id: account(paid?.[0] ?? ""), reference: "" });

      return;
    }

    const checked = await Journal.check(organisation, {
      date: sample.date,
      reference: await BookNumbers.suggestedReference(organisation),
      description: sample.description,
      rate: sample.rate,
      lines: sample.lines.map(([code, debit, credit, memo = "", party]) => ({ account_id: account(code), memo, debit, credit, contact_id: party ? contacts.get(party.contact) ?? null : null, due_date: party?.due ?? null })),
    }, null);

    await Journal.save(organisation, user, checked, null, { is_opening: sample.opening });
  }

  // An invoice made and issued — and voided, if it was — or a bill made and entered, by the person who made it.
  private static async issue(organisation: Organisation, user: User, sample: SampleDocument, account: (code: string) => number, contacts: ReadonlyMap<string, number>, rates: ReadonlyMap<string, number>): Promise<number> {
    const draft = await Documents.create(organisation, user, sample.kind, SampleBooks.input(sample, account, contacts, rates));
    const issued = await Documents.issue(organisation, user, sample.kind, await Documents.find(organisation, sample.kind, draft.id));

    // An invoice that went out the day it was made, and wasn't voided, is marked as sent that afternoon.
    if(sample.kind == "invoice" && !sample.voided)
      await issued.update({ sent_by: user.id, sent_at: new Date(`${sample.date}T15:30:00Z`) });

    if(sample.voided)
      await Documents.void(organisation, user, sample.kind, await Documents.find(organisation, sample.kind, issued.id));

    return issued.id;
  }

  private static input(sample: SampleDocument, account: (code: string) => number, contacts: ReadonlyMap<string, number>, rates: ReadonlyMap<string, number>): DocumentInput {
    return {
      contact_id: contacts.get(sample.contact) ?? null,
      date: sample.date,
      due_date: sample.dueDate,
      prices_include_tax: sample.pricesIncludeTax,
      notes: sample.notes,
      number: sample.number,
      lines: sample.lines.map((line) => ({ description: line.description, account_id: account(line.account), quantity: line.quantity, price: line.price, tax_rate_id: rates.get(line.rate) ?? null })),
    };
  }

}
