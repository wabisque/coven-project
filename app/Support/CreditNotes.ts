import { DB, HttpError, ValidationError } from "@hex-js/hex";
import type Contact from "#app/Models/Contact";
import CreditNote from "#app/Models/CreditNote";
import CreditNoteLine from "#app/Models/CreditNoteLine";
import type Document from "#app/Models/Document";
import type DocumentLine from "#app/Models/DocumentLine";
import type Organisation from "#app/Models/Organisation";
import type User from "#app/Models/User";
import BookNumbers from "#app/Support/BookNumbers";
import DocumentFigures from "#app/Support/DocumentFigures";
import DocumentSides from "#app/Support/DocumentSides";
import Documents from "#app/Support/Documents";
import Journal from "#app/Support/Journal";
import type { CreditNoteInput, DocumentKind } from "#app/Support/internal";

type Show = "all" | "issued" | "void";
type Loaded = CreditNote & { readonly lines: readonly CreditNoteLine[]; readonly document: Document | null; readonly contact: Contact | null };

// Credit notes (I1; the stub's createDocumentCredit(), voidCreditNote(), creditNoteOf() and creditNotePage()): made from an
// issued invoice, or from a bill, a supplier's credit note — some or all of its lines' quantities at their prices and tax. It's
// in the books from the start, numbered from the books' settings (I8) or with the supplier's own number; its entry reverses
// the document's for those amounts, and settles the document first. Voiding takes the entry out, so what it credited is owed
// again; the note stays, marked void, and its number isn't used again.
export default class CreditNotes {
  static readonly shows: readonly Show[] = ["all", "issued", "void"];

  // Credits a document in the books: a date not before the document's nor in the locked period (S7); a reason; and for its
  // lines, quantities of 0 or more, to three places, no more than each has left to credit, at least one above 0.
  static async create(organisation: Organisation, user: User, kind: DocumentKind, document: Document & { readonly lines: readonly DocumentLine[] }, input: CreditNoteInput): Promise<CreditNote> {
    const side = DocumentSides.of(kind);
    const reason = input.reason.trim();
    const credited = await CreditNotes.credited(document.id);
    const taxRates = Documents.rateMap((await organisation.related("taxRates").get()).all());
    const lines = [...document.lines].sort((a, b) => a.position - b.position);

    if(document.isDraft)
      throw new HttpError(422, `${capital(side.issue)} the ${side.noun} before crediting it.`);

    if(document.voided_at !== null)
      throw new HttpError(422, `${document.number} is void, so there's nothing to credit.`);

    if(!Journal.isDay(input.date))
      throw invalid("date", "Enter the credit note's date.");

    if(input.date < document.date)
      throw invalid("date", `A credit note can't be dated before its ${side.noun}.`);

    if(Journal.isLocked(organisation, input.date))
      throw invalid("date", `The books are locked up to ${organisation.lock_date}: date it later.`);

    if(!reason)
      throw invalid("reason", "Say why it's credited.");

    if(reason.length > 200)
      throw invalid("reason", "Keep the reason to 200 characters.");

    const crediting = input.lines.flatMap((asked) => {
      const line = lines[asked.line];
      const left = Math.round(((line?.quantity ?? 0) - (credited[asked.line] ?? 0)) * 1000) / 1000;
      const which = lines.length > 1 ? `Line ${asked.line + 1}: ` : "";

      if(!line)
        throw invalid("lines", `Credit the ${side.noun}'s own lines.`);

      if(asked.quantity == 0)
        return [];

      if(!Documents.isQuantity(asked.quantity))
        throw invalid("lines", `${which}enter a quantity of 0 or more, to at most three places.`);

      if(asked.quantity > left)
        throw invalid("lines", `${which}${left == 0 ? "it's all credited already." : `only ${left} left to credit.`}`);

      return [{ line: asked.line, description: line.description, account_id: line.account_id, quantity: asked.quantity, price: line.price, tax_rate_id: line.tax_rate_id }];
    });

    if(!crediting.length)
      throw invalid("lines", "Credit at least one line.");

    if(DocumentFigures.of(crediting, taxRates, document.prices_include_tax).total <= 0)
      throw invalid("lines", "The credit adds up to nothing: credit a line with a price.");

    const supplier = kind == "bill" ? await CreditNotes.supplierNumber(organisation, input.number ?? "", document.contact_id) : null;

    if(supplier && await organisation.related("entries").where("reference", supplier).exists())
      throw invalid("number", `${supplier} is already another entry's reference.`);

    for(let attempt = 0; ; attempt++) {
      const next = kind == "invoice" ? await CreditNotes.nextNumber(organisation, attempt) : 0;
      const number = supplier ?? BookNumbers.written(organisation.credit_note_prefix, next);

      try {
        const note = await DB.transaction(async () => {
          const made = await CreditNote.create({ organisation_id: organisation.id, kind, number, document_id: document.id, contact_id: document.contact_id, date: input.date, reason, prices_include_tax: document.prices_include_tax, issued_by: user.id, issued_at: new Date() });

          await CreditNoteLine.query().insert(crediting.map((line, position) => ({ ...line, quantity: String(line.quantity), position, credit_note_id: made.id })));

          const entry = await Journal.save(organisation, user, {
            date: input.date,
            reference: number,
            description: side.creditDescription((await organisation.related("contacts").where("id", document.contact_id).firstOrFail()).name),
            rate: null,
            lines: await Documents.entryLines(organisation, kind, { contact_id: document.contact_id, prices_include_tax: document.prices_include_tax, lines: crediting }, document.number ?? "", true, null),
          }, null, { source: { type: "credit", id: made.id } });

          await made.update({ entry_id: entry.id });

          return made;
        });

        if(kind == "invoice" && organisation.next_credit_note !== null && next >= organisation.next_credit_note)
          await organisation.update({ next_credit_note: next + 1 });

        return note;
      } catch(error) {
        if(kind == "invoice" && error instanceof ValidationError && attempt < 5)
          continue;

        throw error;
      }
    }
  }

  // Voids a credit note, unless it's in the locked period (S7): its entry comes out, so what it credited is owed again.
  static async void(organisation: Organisation, user: User, note: CreditNote): Promise<CreditNote> {
    if(note.voided_at !== null)
      throw new HttpError(422, `${note.number} is already void.`);

    if(Journal.isLocked(organisation, note.date))
      throw new HttpError(422, `The books are locked up to ${organisation.lock_date}, so ${note.number} can't be voided.`);

    await DB.transaction(async () => {
      await organisation.related("entries").where("id", note.entry_id ?? 0).delete();
      await note.update({ entry_id: null, voided_by: user.id, voided_at: new Date() });
    });

    return note;
  }

  // How much of each line of a document its credit notes that aren't void credit, by the line's place, to three places.
  static async credited(documentId: number): Promise<number[]> {
    const lines = await CreditNoteLine.query()
      .join("credit_notes", "credit_notes.id", "credit_note_lines.credit_note_id")
      .where("credit_notes.document_id", documentId)
      .whereNull("credit_notes.voided_at")
      .selectRaw<{ line: number; quantity: string }>("credit_note_lines.line as line, credit_note_lines.quantity as quantity")
      .get();
    const credited: number[] = [];

    for(const row of lines)
      credited[row.line] = (credited[row.line] ?? 0) + Number(row.quantity);

    return Array.from(credited, (value) => Math.round((value ?? 0) * 1000) / 1000);
  }

  // The number the next credit note takes (I8): the next as the books' settings show it, past any number a credit note of
  // ours or an entry already has. A try after the first starts further on.
  static async nextNumber(organisation: Organisation, skip = 0): Promise<number> {
    const prefix = organisation.credit_note_prefix.replace(/[\\%_]/g, "\\$&");
    const references = await organisation.related("entries").where("reference", "like", `${prefix}%`).pluck("reference");
    const numbers = await organisation.related("creditNotes").where("kind", "invoice").where("number", "like", `${prefix}%`).pluck("number");
    const taken = new Set([...references, ...numbers].flatMap((text) => text === null ? [] : [text.toLowerCase()]));
    let next = await BookNumbers.nextCreditNote(organisation);

    while(taken.has(BookNumbers.written(organisation.credit_note_prefix, next).toLowerCase()))
      next++;

    return next + skip;
  }

  // A supplier's own number for their credit note (I8): required, at most 40 characters, and not one they've already used for
  // another credit note.
  static async supplierNumber(organisation: Organisation, number: string, contactId: number): Promise<string> {
    const trimmed = number.trim();

    if(!trimmed)
      throw invalid("number", "Enter the supplier's number for the credit note.");

    if(trimmed.length > 40)
      throw invalid("number", "Keep the number to 40 characters.");

    if(await organisation.related("creditNotes").where("kind", "bill").where("contact_id", contactId).where("number", trimmed).exists()) {
      const name = (await organisation.related("contacts").where("id", contactId).first())?.name ?? "This supplier";

      throw invalid("number", `${name}${name.endsWith("s") ? "'" : "'s"} credit note ${trimmed} is already in.`);
    }

    return trimmed;
  }

  // One credit note of the organisation, with what its answer needs.
  static async find(organisation: Organisation, id: number) {
    return organisation.related("creditNotes").where("id", id).with("lines", "document", "contact").firstOrFail() as unknown as Promise<Loaded>;
  }

  // A credit note as the API answers: its document's number, the contact's name, what it adds up to, and whether it's void.
  static async present(organisation: Organisation, notes: readonly Loaded[]) {
    const rates = Documents.rateMap((await organisation.related("taxRates").get()).all());
    const people = new Map((await organisation.related("members").whereIn("users.id", [...new Set(notes.flatMap((note) => [note.issued_by, note.voided_by].flatMap((id) => id ?? [])))]).get()).all().map((user) => [user.id, user.name] as const));
    const name = (id: number | null) => id === null ? null : people.get(id) ?? "Someone who has since left";

    return notes.map((note) => {
      const lines = [...note.lines].sort((a, b) => a.position - b.position);
      const figures = DocumentFigures.of(lines, rates, note.prices_include_tax);

      return {
        id: note.id,
        kind: note.kind as DocumentKind,
        number: note.number,
        invoice_id: note.document_id,
        invoice_number: note.document?.number ?? "",
        contact_id: note.contact_id,
        contact_name: note.contact?.name ?? "",
        date: note.date,
        reason: note.reason,
        prices_include_tax: note.prices_include_tax,
        lines: lines.map((line) => ({ line: line.line, description: line.description, account_id: line.account_id, quantity: line.quantity, price: line.price, tax_rate_id: line.tax_rate_id })),
        net: figures.net,
        taxes: figures.taxes,
        total: figures.total,
        status: note.voided_at === null ? "issued" : "void",
        entry_id: note.entry_id,
        issued_by: name(note.issued_by) ?? "",
        issued_at: note.issued_at,
        voided_by: name(note.voided_by),
        voided_at: note.voided_at,
      };
    });
  }

  // A page of a kind's credit notes, newest first: ours, made from invoices, or suppliers', made from bills.
  static async page(organisation: Organisation, kind: DocumentKind, filters: { show: Show; from: string; to: string; search: string; page: number }, perPage: number) {
    const notes = (await organisation.related("creditNotes").where("kind", kind).with("lines", "document", "contact").get()).all() as unknown as Loaded[];
    const all = await CreditNotes.present(organisation, notes);
    const search = filters.search.trim().toLowerCase();
    const matching = all
      .filter((one) => (!filters.from || one.date >= filters.from) && (!filters.to || one.date <= filters.to))
      .filter((one) => !search || [one.number, one.invoice_number, one.contact_name].some((text) => text.toLowerCase().includes(search)))
      .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
    const shown = matching.filter((one) => filters.show == "all" || one.status == filters.show);
    const pages = Math.max(1, Math.ceil(shown.length / perPage));
    const page = Math.min(Math.max(1, filters.page), pages);
    const count = (show: Show) => matching.filter((one) => show == "all" || one.status == show).length;

    return {
      currency: organisation.currency,
      rows: shown.slice((page - 1) * perPage, page * perPage),
      total: shown.length,
      counts: { all: count("all"), issued: count("issued"), void: count("void") },
      recorded: all.length,
      page,
      page_size: perPage,
    };
  }
}

function capital(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function invalid(field: string, message: string) {
  return new ValidationError({ [field]: [message] });
}
