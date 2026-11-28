import { DB, HttpError, ValidationError } from "@hex-js/hex";
import Account from "#app/Models/Account";
import Contact from "#app/Models/Contact";
import Document from "#app/Models/Document";
import DocumentLine from "#app/Models/DocumentLine";
import Entry from "#app/Models/Entry";
import type Organisation from "#app/Models/Organisation";
import type User from "#app/Models/User";
import BookNumbers from "#app/Support/BookNumbers";
import CreditNotes from "#app/Support/CreditNotes";
import DocumentFigures from "#app/Support/DocumentFigures";
import DocumentSides from "#app/Support/DocumentSides";
import Journal from "#app/Support/Journal";
import Settlement from "#app/Support/Settlement";
import type { CheckedDocument, CheckedEntry, CheckedLine, DocumentInput, DocumentKind } from "#app/Support/internal";

// Invoices and bills (I1–I10; the stub's checkInvoice(), createDocument(), updateDocument(), issueDocument(), voidDocument()
// and their kin): what's refused in one, in the stub's words on the field each is about, and keeping them. A draft isn't in
// the books; issuing an invoice, or entering a bill, makes its entry (I5) and gives an invoice its number (I8); changing one
// in the books rewrites its entry, and voiding takes it out, the document staying, marked void. Each is found through the
// organisation, so another's id is a 404.
export default class Documents {
  // The document of a kind with an id, in the organisation, with its lines in order.
  static async find(organisation: Organisation, kind: DocumentKind, id: number): Promise<Document & { readonly lines: readonly DocumentLine[] }> {
    const found = await organisation.related("documents").where("kind", kind).where("id", id).with("lines").firstOrFail();

    return found as typeof found & { readonly lines: readonly DocumentLine[] };
  }

  // Keeps a new draft (I6): not in the books.
  static async create(organisation: Organisation, user: User, kind: DocumentKind, input: DocumentInput): Promise<Document> {
    const checked = await Documents.check(organisation, kind, input, null);
    const number = kind == "bill" ? await Documents.supplierNumber(organisation, input.number ?? "", checked.contact_id, null) : null;

    return DB.transaction(async () => {
      const { lines, ...own } = checked;
      const document = await Document.create({ ...own, organisation_id: organisation.id, kind, number, created_by: user.id });

      await Documents.keepLines(document.id, lines);

      return document;
    });
  }

  // Saves a draft's changes; or, once it's in the books, a document's (I6), while nothing's paid on it, its entry rewritten,
  // neither its date nor its new one in the locked period (S7).
  static async update(organisation: Organisation, user: User, kind: DocumentKind, existing: Document & { readonly lines: readonly DocumentLine[] }, input: DocumentInput): Promise<Document> {
    const supplierNumber = (contactId: number) => kind == "bill" ? Documents.supplierNumber(organisation, input.number ?? "", contactId, existing.id) : Promise.resolve(existing.number);

    if(existing.isDraft) {
      const checked = await Documents.check(organisation, kind, input, existing);
      const number = await supplierNumber(checked.contact_id);

      await DB.transaction(async () => {
        const { lines, ...own } = checked;

        await existing.update({ ...own, number });
        await DocumentLine.where("document_id", existing.id).delete();
        await Documents.keepLines(existing.id, lines);
      });

      return existing;
    }

    await Documents.requireChangeable(organisation, kind, existing, "changed");

    const checked = await Documents.check(organisation, kind, input, existing);
    const number = await supplierNumber(checked.contact_id);

    if(Journal.isLocked(organisation, checked.date))
      throw invalid("date", `The books are locked up to ${organisation.lock_date}: date it later.`);

    const entry = await Entry.where("organisation_id", organisation.id).where("id", existing.entry_id ?? 0).firstOrFail();

    await DB.transaction(async () => {
      const { lines, ...own } = checked;

      await existing.update({ ...own, number, changed_by: user.id, changed_at: new Date() });
      await DocumentLine.where("document_id", existing.id).delete();
      await Documents.keepLines(existing.id, lines);
      await Journal.save(organisation, user, await Documents.entryFor(organisation, kind, number ?? "", checked), entry, { source: { type: kind, id: existing.id } });
    });

    return existing;
  }

  // Puts a draft in the books (I5): checked again and given its entry — an invoice issued, numbered from the books (I8); a
  // bill entered, under the supplier's number. Not dated on or before the lock date (S7).
  static async issue(organisation: Organisation, user: User, kind: DocumentKind, existing: Document & { readonly lines: readonly DocumentLine[] }): Promise<Document> {
    const side = DocumentSides.of(kind);

    if(!existing.isDraft)
      throw new HttpError(422, `${existing.number} has already been ${side.issued}.`);

    const input: DocumentInput = {
      contact_id: existing.contact_id,
      date: existing.date,
      due_date: existing.due_date,
      prices_include_tax: existing.prices_include_tax,
      notes: existing.notes ?? "",
      number: existing.number,
      lines: existing.lines.map((line) => ({ description: line.description, account_id: line.account_id, quantity: line.quantity, price: line.price, tax_rate_id: line.tax_rate_id })),
    };
    const checked = await Documents.check(organisation, kind, input, existing);

    if(Journal.isLocked(organisation, checked.date))
      throw invalid("date", `The books are locked up to ${organisation.lock_date}: date it later to ${side.issue} it.`);

    // An invoice's number is the next the books' settings give; one taken by another entry in the meantime is passed over.
    for(let attempt = 0; ; attempt++) {
      const next = kind == "invoice" ? await Documents.nextInvoiceNumber(organisation, attempt) : 0;
      const number = kind == "invoice" ? BookNumbers.written(organisation.invoice_prefix, next) : existing.number ?? "";

      if(kind == "bill" && await organisation.related("entries").where("reference", number).exists())
        throw invalid("number", `${number} is already another entry's reference.`);

      try {
        await DB.transaction(async () => {
          const entry = await Journal.save(organisation, user, await Documents.entryFor(organisation, kind, number, checked), null, { source: { type: kind, id: existing.id } });

          await existing.update({ number, entry_id: entry.id, issued_by: user.id, issued_at: new Date() });
        });
      } catch(error) {
        if(kind == "invoice" && error instanceof ValidationError && attempt < 5)
          continue;

        throw error;
      }

      if(kind == "invoice" && organisation.next_invoice !== null && Number(BookNumbers.numberIn(existing.number ?? "", organisation.invoice_prefix)) >= organisation.next_invoice)
        await organisation.update({ next_invoice: Number(BookNumbers.numberIn(existing.number ?? "", organisation.invoice_prefix)) + 1 });

      return existing;
    }
  }

  // Voids a document in the books (I6) while nothing's paid on it: its entry comes out of the books; it stays, marked void,
  // and its number isn't used again (I8).
  static async void(organisation: Organisation, user: User, kind: DocumentKind, existing: Document & { readonly lines: readonly DocumentLine[] }): Promise<Document> {
    if(existing.isDraft)
      throw new HttpError(422, "A draft isn't in the books: delete it instead.");

    await Documents.requireChangeable(organisation, kind, existing, "voided");
    await DB.transaction(async () => {
      await Entry.where("organisation_id", organisation.id).where("id", existing.entry_id ?? 0).delete();
      await existing.update({ entry_id: null, voided_by: user.id, voided_at: new Date() });
    });

    return existing;
  }

  // Removes a draft for good; one in the books stays there.
  static async destroy(kind: DocumentKind, existing: Document): Promise<void> {
    if(!existing.isDraft)
      throw new HttpError(422, `${existing.number} has been ${DocumentSides.of(kind).issued}, so it stays in the books.`);

    await existing.delete();
  }

  // Marks an invoice in the books as sent to the customer (I10): now, and who. It doesn't touch the books, so a paid
  // invoice, or one in the locked period, can be marked too.
  static async markSent(user: User, existing: Document): Promise<Document> {
    if(existing.isDraft)
      throw new HttpError(422, "Issue the invoice before marking it as sent.");

    if(existing.voided_at !== null)
      throw new HttpError(422, `${existing.number} is void.`);

    if(existing.sent_at !== null)
      throw new HttpError(422, `${existing.number} is already marked as sent.`);

    await existing.update({ sent_by: user.id, sent_at: new Date() });

    return existing;
  }

  // Clears an invoice's being sent (I10), if it was marked by mistake.
  static async markNotSent(existing: Document): Promise<Document> {
    if(existing.sent_at === null)
      throw new HttpError(422, `${existing.number ?? "This invoice"} isn't marked as sent.`);

    await existing.update({ sent_by: null, sent_at: null });

    return existing;
  }

  // Refuses changing or voiding a document in the books (I6) once it's void, once anything's paid on it — a payment recorded
  // on it, or a payment entered in Transactions that settles it — or while it's in the locked period (S7).
  static async requireChangeable(organisation: Organisation, kind: DocumentKind, document: Document & { readonly lines: readonly DocumentLine[] }, doing: string): Promise<void> {
    if(document.voided_at !== null)
      throw new HttpError(422, `${document.number} is void, so it can't be ${doing}.`);

    if((await CreditNotes.credited(document.id)).some(Boolean))
      throw new HttpError(422, `${document.number} has a credit note, so it can't be ${doing}.`);

    const owed = await Documents.owed(organisation, kind, document);
    const totals = await Documents.totals(organisation, document);

    if(owed < totals.total)
      throw new HttpError(422, `Something's paid on ${document.number}, so it can't be ${doing}.`);

    if(Journal.isLocked(organisation, document.date))
      throw new HttpError(422, `The books are locked up to ${organisation.lock_date}, so ${document.number} can't be ${doing}.`);

  }

  // What a document adds up to.
  static async totals(organisation: Organisation, document: Document & { readonly lines: readonly DocumentLine[] }) {
    const rates = Documents.rateMap((await organisation.related("taxRates").get()).all());

    return DocumentFigures.of(document.lines, rates, document.prices_include_tax);
  }

  // What's still owed on a document in the books: what's left of its charge once the contact's payments have settled their
  // oldest charges (I7).
  static async owed(organisation: Organisation, kind: DocumentKind, document: Document): Promise<number> {
    if(document.entry_id === null)
      return 0;

    const settled = (await Settlement.side(organisation, DocumentSides.of(kind).partySubType, { contactId: document.contact_id })).get(document.contact_id);

    return settled?.charges.find((charge) => charge.entry_id == document.entry_id)?.left ?? 0;
  }

  // A document's input, checked and tidied (I2): a customer (on an invoice) or a supplier (on a bill); a date, not before the
  // books start, and a due date not before it; one line or more, each described, on an income account (an expense or asset
  // account on a bill), with a quantity, a price and a tax rate; and a total above 0. What the document already had stays
  // allowed though archived since.
  static async check(organisation: Organisation, kind: DocumentKind, input: DocumentInput, existing: (Document & { readonly lines: readonly DocumentLine[] }) | null): Promise<CheckedDocument> {
    const side = DocumentSides.of(kind);
    const contact = input.contact_id ? await organisation.related("contacts").where("id", input.contact_id).first() : null;
    const booksStart = await BookNumbers.booksStart(organisation);

    if(!contact || contact.kind == side.notParty)
      throw invalid("contact_id", `Choose a ${side.party}.`);

    if(contact.archived && contact.id != existing?.contact_id)
      throw invalid("contact_id", kind == "invoice" ? `${contact.name} is archived; restore them to invoice them.` : `${contact.name} is archived; restore them to enter their bills.`);

    if(!Journal.isDay(input.date))
      throw invalid("date", `Enter the ${side.noun}'s date.`);

    if(booksStart && input.date < booksStart)
      throw invalid("date", `${capital(side.nouns)} can't be dated before your books start (${booksStart}).`);

    if(!Journal.isDay(input.due_date) || input.due_date < input.date)
      throw invalid("due_date", `Enter a due date on or after the ${side.noun}'s date.`);

    if(!input.lines.length)
      throw invalid("lines", `${kind == "invoice" ? "An" : "A"} ${side.noun} needs a line.`);

    const accounts = new Map((await organisation.related("accounts").whereIn("id", input.lines.flatMap((line) => line.account_id ?? [])).get()).all().map((account) => [account.id, account] as const));
    const taxRates = (await organisation.related("taxRates").get()).all();
    const rates = new Map(taxRates.map((rate) => [rate.id, rate] as const));
    const lines = input.lines.map((line, index) => {
      const which = input.lines.length > 1 ? `Line ${index + 1}: ` : "";
      const description = line.description.trim();
      const account = accounts.get(line.account_id ?? 0);
      const rate = rates.get(line.tax_rate_id ?? 0);

      if(!description)
        throw invalid("lines", `${which}describe what it's for.`);

      if(!account || !side.lineAccounts(account))
        throw invalid("lines", `${which}choose ${side.lineAccountsName}.`);

      if(account.archived && !existing?.lines.some((old) => old.account_id == account.id))
        throw invalid("lines", `${which}${account.name} is archived; restore it to use it.`);

      if(account.currency != organisation.currency)
        throw invalid("lines", `${which}${account.name} is in ${account.currency}; ${side.nouns} are in ${organisation.currency}.`);

      if(!Documents.isQuantity(line.quantity))
        throw invalid("lines", `${which}enter a quantity above 0, to at most three places.`);

      if(!Number.isSafeInteger(line.price) || line.price < 0 || line.price > 1e12)
        throw invalid("lines", `${which}enter a price of 0 or more.`);

      if(!rate || (rate.archived && !existing?.lines.some((old) => old.tax_rate_id == rate.id)))
        throw invalid("lines", `${which}choose a tax rate.`);

      return { description, account_id: account.id, quantity: line.quantity, price: line.price, tax_rate_id: rate.id };
    });
    const totals = DocumentFigures.of(lines, Documents.rateMap(taxRates), input.prices_include_tax);

    if(totals.total <= 0)
      throw invalid("lines", `The ${side.noun} adds up to nothing: give a line a price.`);

    return { contact_id: contact.id, date: input.date, due_date: input.due_date, prices_include_tax: input.prices_include_tax, notes: input.notes.trim(), lines };
  }

  // A quantity a line can have: more than 0, to at most three places (2.5 kg, 0.125 t).
  static isQuantity(quantity: number): boolean {
    return Number.isFinite(quantity) && quantity > 0 && quantity <= 1_000_000 && Math.abs(Math.round(quantity * 1000) - quantity * 1000) < 1e-6;
  }

  // A supplier's own number for a bill or credit note (I8): required, at most 40 characters, and not one they've already
  // used for another bill.
  static async supplierNumber(organisation: Organisation, number: string, contactId: number, existingId: number | null, what = "bill"): Promise<string> {
    const trimmed = number.trim();

    if(!trimmed)
      throw invalid("number", `Enter the supplier's number for the ${what}.`);

    if(trimmed.length > 40)
      throw invalid("number", "Keep the number to 40 characters.");

    const taken = await organisation.related("documents").where("kind", "bill").where("contact_id", contactId).where("number", trimmed).get();

    if(taken.some((one) => one.id != existingId)) {
      const name = (await Contact.where("id", contactId).first())?.name ?? "This supplier";

      throw invalid("number", `${name}${name.endsWith("s") ? "'" : "'s"} ${what} ${trimmed} is already in.`);
    }

    return trimmed;
  }

  // The number the next invoice is issued with (I8): the next as the books' settings show it, past any number an invoice or
  // an entry already has. A try after the first starts further on, the earlier having been taken as it was being saved.
  static async nextInvoiceNumber(organisation: Organisation, skip = 0): Promise<number> {
    const prefix = organisation.invoice_prefix.replace(/[\\%_]/g, "\\$&");
    const references = await organisation.related("entries").where("reference", "like", `${prefix}%`).pluck("reference");
    const numbers = await organisation.related("documents").where("kind", "invoice").where("number", "like", `${prefix}%`).pluck("number");
    const taken = new Set([...references, ...numbers].flatMap((text) => text === null ? [] : [text.toLowerCase()]));
    let next = await BookNumbers.nextInvoice(organisation);

    while(taken.has(BookNumbers.written(organisation.invoice_prefix, next).toLowerCase()))
      next++;

    return next + skip;
  }

  // The entry a document makes once it's in the books (I5): its total on Receivables (debited, for an invoice) or Payables
  // (credited, for a bill), naming the contact with the due date, against each line's account (before tax) and each rate's Tax
  // account on the other side; its reference the document's number.
  static async entryFor(organisation: Organisation, kind: DocumentKind, number: string, checked: CheckedDocument): Promise<CheckedEntry> {
    const side = DocumentSides.of(kind);
    const contact = await Contact.where("id", checked.contact_id).firstOrFail();

    return {
      date: checked.date,
      reference: number,
      description: side.description(contact.name),
      rate: null,
      lines: await Documents.entryLines(organisation, kind, checked, number, false, checked.due_date),
    };
  }

  // The lines of a document's entry (I5) — a credit note's (`reversed`) is the same turned round, with no due date and the
  // contact's line last.
  static async entryLines(organisation: Organisation, kind: DocumentKind, document: Pick<CheckedDocument, "contact_id" | "prices_include_tax" | "lines">, memo: string, reversed: boolean, dueDate: string | null): Promise<CheckedLine[]> {
    const side = DocumentSides.of(kind);
    const rates = (await organisation.related("taxRates").get()).all();
    const totals = DocumentFigures.of(document.lines, Documents.rateMap(rates), document.prices_include_tax);
    const party = await Documents.partyAccount(organisation, kind);
    const partyDebit = side.debitsParty != reversed;
    const posting = (amount: number, debit: boolean) => debit ? { debit: amount, credit: 0, base_debit: amount, base_credit: 0 } : { debit: 0, credit: amount, base_debit: 0, base_credit: amount };
    const mine: CheckedLine = { account_id: party.id, memo, ...posting(totals.total, partyDebit), contact_id: document.contact_id, due_date: reversed ? null : dueDate };
    const lines: CheckedLine[] = document.lines.flatMap((line, index) => (totals.lines[index]?.net ?? 0)
      ? [{ account_id: line.account_id, memo: line.description, ...posting(totals.lines[index]?.net ?? 0, !partyDebit), contact_id: null, due_date: null }]
      : []);

    for(const tax of totals.taxes) {
      const accountId = rates.find((rate) => rate.id == tax.tax_rate_id)?.account_id;

      if(accountId != null && tax.amount)
        lines.push({ account_id: accountId, memo: tax.name, ...posting(tax.amount, !partyDebit), contact_id: null, due_date: null });
    }

    return reversed ? [...lines, mine] : [mine, ...lines];
  }

  // The account a document's total goes on: the first Receivables account in the chart for an invoice, the first Payables
  // one for a bill.
  static async partyAccount(organisation: Organisation, kind: DocumentKind): Promise<Account> {
    const side = DocumentSides.of(kind);
    const accounts = await organisation.related("accounts").where("sub_type", side.partySubType).where("archived", 0).get();
    const first = [...accounts].sort((a, b) => (a.code ?? "").localeCompare(b.code ?? ""))[0];

    if(!first)
      throw new HttpError(422, `Add a ${side.partySubType} account to your chart first.`);

    return first;
  }

  // A tax rate's name and percentage by its id, as the figures read them.
  static rateMap(rates: readonly { id: number; name: string; rate: number }[]): Map<number, { name: string; rate: number }> {
    return new Map(rates.map((rate) => [rate.id, { name: rate.name, rate: rate.rate }] as const));
  }

  private static async keepLines(documentId: number, lines: CheckedDocument["lines"]): Promise<void> {
    await DocumentLine.query().insert(lines.map((line, position) => ({ ...line, quantity: String(line.quantity), document_id: documentId, position })));
  }
}

function capital(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function invalid(field: string, message: string) {
  return new ValidationError({ [field]: [message] });
}
