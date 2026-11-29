import type Contact from "#app/Models/Contact";
import type CreditNote from "#app/Models/CreditNote";
import type CreditNoteLine from "#app/Models/CreditNoteLine";
import type Document from "#app/Models/Document";
import type DocumentLine from "#app/Models/DocumentLine";
import type Organisation from "#app/Models/Organisation";
import type User from "#app/Models/User";
import DocumentFigures from "#app/Support/DocumentFigures";
import DocumentSides from "#app/Support/DocumentSides";
import Documents from "#app/Support/Documents";
import Payments from "#app/Support/Payments";
import Settlement from "#app/Support/Settlement";
import type { DocumentKind } from "#app/Support/internal";

type Loaded = Document & {
  readonly lines: readonly DocumentLine[];
  readonly contact: Contact | null;
  readonly creator: User | null;
  readonly issuer: User | null;
  readonly changer: User | null;
  readonly voider: User | null;
  readonly sender: User | null;
};

// Where a document is (I6, I7): a draft isn't in the books; an issued one awaits payment, is part paid or paid, or is
// overdue — something owed past its due date; one whose credit notes credit all of it is credited (I1).
type Status = "draft" | "issued" | "part_paid" | "paid" | "credited" | "overdue" | "void";

// Which documents the list's Show picks (I11).
type Show = "all" | "draft" | "awaiting" | "overdue" | "paid" | "void";

// Invoices and bills as the API answers (I1–I11; the stub's invoiceOf(), invoicePage() and oneInvoice()): what each adds up
// to in the base currency's minor units — before tax, the tax by rate, the total — and what's still owed on it: what's left
// of its charge once the contact's payments have settled their oldest charges first (I7), and so its status.
export default class DocumentViews {
  static readonly shows: readonly Show[] = ["all", "draft", "awaiting", "overdue", "paid", "void"];

  // One document, as the API answers.
  static async one(organisation: Organisation, kind: DocumentKind, document: Pick<Document, "id" | "contact_id">, today: string) {
    const [found] = await DocumentViews.many(organisation, kind, [document.id], today, document.contact_id);

    return found as NonNullable<typeof found>;
  }

  // Every document of a kind, newest first, or the ones asked for — with `settled`, what a contact's payments have settled, if the
  // caller has it already (page() does), else worked out here.
  static async many(organisation: Organisation, kind: DocumentKind, ids: readonly number[] | null, today: string, contactId?: number, known?: Awaited<ReturnType<typeof Settlement.side>>) {
    const query = organisation.related("documents").where("kind", kind).with("lines", "contact", "creator", "issuer", "changer", "voider", "sender");

    if(ids)
      query.whereIn("id", ids);

    const documents = (await query.get()).all() as unknown as Loaded[];
    const rates = Documents.rateMap((await organisation.related("taxRates").get()).all());
    const settled = known ?? await Settlement.side(organisation, DocumentSides.of(kind).partySubType, contactId ? { contactId } : {});
    const payments = await Payments.on(organisation, documents.map((document) => document.id));
    // The credit notes that aren't void, with their lines, by the document they credit.
    const notes = documents.length
      ? (await organisation.related("creditNotes").whereIn("document_id", documents.map((document) => document.id)).whereNull("voided_at").with("lines").get()).all() as unknown as (CreditNote & { readonly lines: readonly CreditNoteLine[] })[]
      : [];

    return documents
      .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)
      .map((document) => DocumentViews.present(document, rates, settled.get(document.contact_id), today, payments.get(document.id) ?? [], notes.filter((note) => note.document_id == document.id)));
  }

  // A page of a kind's documents (I11): what's owed on them, and of it what's overdue. Where each document stands — its status
  // and what's owed on it — is worked out for all of them, from their lines and the contacts' settlement, which the counts, the
  // totals and the filters need; the rest (who made it, its payments, its credit notes' lines) is loaded only for the ones on the
  // page, so a book of thousands of invoices costs what the page does.
  static async page(organisation: Organisation, kind: DocumentKind, filters: { show: Show; from: string; to: string; search: string; page: number }, today: string, perPage: number) {
    const documents = (await organisation.related("documents").where("kind", kind).with("lines", "contact").get()).all() as unknown as (Document & { readonly lines: readonly DocumentLine[]; readonly contact: Contact | null })[];
    const rates = Documents.rateMap((await organisation.related("taxRates").get()).all());
    const settled = await Settlement.side(organisation, DocumentSides.of(kind).partySubType, {});
    const notes = (await organisation.related("creditNotes").whereNull("voided_at").with("lines").get()).all() as unknown as (CreditNote & { readonly lines: readonly CreditNoteLine[] })[];
    const standings = documents.map((document) => ({ document, ...DocumentViews.standing(document, rates, settled.get(document.contact_id), today, notes.filter((note) => note.document_id == document.id)) }));
    const search = filters.search.trim().toLowerCase();
    const matching = standings
      .filter(({ document }) => (!filters.from || document.date >= filters.from) && (!filters.to || document.date <= filters.to))
      .filter(({ document }) => !search || (document.number ?? "").toLowerCase().includes(search) || (document.contact?.name ?? "").toLowerCase().includes(search));
    const shown = matching
      .filter((one) => DocumentViews.matches(one.status, filters.show))
      .sort((a, b) => b.document.date.localeCompare(a.document.date) || b.document.id - a.document.id);
    const pages = Math.max(1, Math.ceil(shown.length / perPage));
    const page = Math.min(Math.max(1, filters.page), pages);
    const count = (show: Show) => matching.filter((one) => DocumentViews.matches(one.status, show)).length;
    const ids = shown.slice((page - 1) * perPage, page * perPage).map(({ document }) => document.id);

    return {
      currency: organisation.currency,
      rows: ids.length ? await DocumentViews.many(organisation, kind, ids, today, undefined, settled) : [],
      total: shown.length,
      counts: { all: count("all"), draft: count("draft"), awaiting: count("awaiting"), overdue: count("overdue"), paid: count("paid"), void: count("void") },
      owed: standings.reduce((sum, one) => sum + one.owed, 0),
      overdue: standings.filter((one) => one.status == "overdue").reduce((sum, one) => sum + one.owed, 0),
      recorded: standings.length,
      page,
      page_size: perPage,
      today,
    };
  }

  // What a document is worth and where it stands, from its lines and its credit notes' alone (I6, I7, I1): its status, and what's
  // owed on it.
  private static standing(document: Document & { readonly lines: readonly DocumentLine[] }, rates: ReadonlyMap<number, { name: string; rate: number }>, settled: Parameters<typeof Settlement.ageing>[0], today: string, notes: readonly (CreditNote & { readonly lines: readonly CreditNoteLine[] })[]): { status: Status; owed: number } {
    const lines = [...document.lines].sort((a, b) => a.position - b.position);

    if(document.voided_at !== null)
      return { status: "void", owed: 0 };

    if(document.isDraft)
      return { status: "draft", owed: 0 };

    const total = DocumentFigures.of(lines, rates, document.prices_include_tax).total;
    const owed = Settlement.left(settled, document.entry_id);
    const late = owed > 0 && document.due_date < today;

    return { status: owed == 0 ? DocumentViews.creditedInFull(lines, DocumentViews.creditedQuantities(lines, notes)) ? "credited" : "paid" : late ? "overdue" : owed < total ? "part_paid" : "issued", owed };
  }

  // How much of each line its credit notes credit, to three places as quantities are.
  private static creditedQuantities(lines: readonly DocumentLine[], notes: readonly (CreditNote & { readonly lines: readonly CreditNoteLine[] })[]): number[] {
    return lines.map((_, index) => Math.round(notes.reduce((sum, note) => sum + note.lines.filter((line) => line.line == index).reduce((within, line) => within + line.quantity, 0), 0) * 1000) / 1000);
  }

  // Every line credited in full: whatever was paid on it is now the contact's credit.
  private static creditedInFull(lines: readonly DocumentLine[], credited: readonly number[]): boolean {
    return lines.every((line, index) => (credited[index] ?? 0) >= line.quantity);
  }

  private static matches(status: Status, show: Show): boolean {
    switch(show) {
      case "all":
        return true;
      case "awaiting":
        return status == "issued" || status == "part_paid";
      // Nothing owed: paid, or credited in full.
      case "paid":
        return status == "paid" || status == "credited";
      default:
        return status == show;
    }
  }

  private static present(document: Loaded, rates: ReadonlyMap<number, { name: string; rate: number }>, settled: Parameters<typeof Settlement.ageing>[0], today: string, payments: readonly unknown[], notes: readonly (CreditNote & { readonly lines: readonly CreditNoteLine[] })[]) {
    const lines = [...document.lines].sort((a, b) => a.position - b.position);
    const figures = DocumentFigures.of(lines, rates, document.prices_include_tax);
    const name = (user: User | null, id: number | null) => id === null ? null : user?.name ?? "Someone who has since left";
    const credited = DocumentViews.creditedQuantities(lines, notes);
    const credits = notes.map((note) => ({ id: note.id, number: note.number, date: note.date, total: DocumentFigures.of(note.lines, rates, note.prices_include_tax).total }));
    const base = {
      id: document.id,
      kind: document.kind as DocumentKind,
      number: document.number,
      contact_id: document.contact_id,
      contact_name: document.contact?.name ?? "",
      date: document.date,
      due_date: document.due_date,
      prices_include_tax: document.prices_include_tax,
      lines: lines.map((line) => ({ description: line.description, account_id: line.account_id, quantity: line.quantity, price: line.price, tax_rate_id: line.tax_rate_id })),
      notes: document.notes ?? "",
      net: figures.net,
      taxes: figures.taxes,
      total: figures.total,
      credits,
      credited,
      entry_id: document.entry_id,
      created_by: name(document.creator, document.created_by) ?? "",
      issued_by: name(document.issuer, document.issued_by),
      issued_at: document.issued_at,
      changed_by: name(document.changer, document.changed_by),
      changed_at: document.changed_at,
      voided_by: name(document.voider, document.voided_by),
      voided_at: document.voided_at,
      sent_by: name(document.sender, document.sent_by),
      sent_at: document.sent_at,
    };

    if(document.voided_at !== null)
      return { ...base, status: "void" as Status, owed: 0, payments: [] as readonly unknown[] };

    if(document.isDraft)
      return { ...base, status: "draft" as Status, owed: 0, payments: [] as readonly unknown[] };

    const owed = Settlement.left(settled, document.entry_id);
    const late = owed > 0 && document.due_date < today;
    const status: Status = owed == 0 ? DocumentViews.creditedInFull(lines, credited) ? "credited" : "paid" : late ? "overdue" : owed < figures.total ? "part_paid" : "issued";

    return { ...base, status, owed, payments };
  }
}
