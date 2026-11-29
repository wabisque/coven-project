import type Contact from "#app/Models/Contact";
import CreditNote from "#app/Models/CreditNote";
import Document from "#app/Models/Document";
import EntryLine from "#app/Models/EntryLine";
import type Organisation from "#app/Models/Organisation";
import type { Ageing, ContactLine, PartySide, Settled } from "#app/Support/internal";

const DAY = 24 * 60 * 60 * 1000;

// A contact's charges' `left`, by entry, once it's been asked for (Settlement.left()).
const INDEXES = new WeakMap<Settled["charges"], ReadonlyMap<number, number>>();

// What a contact owes or is owed (K2, P13; the stub's settledSide() and contactSide()): their lines on a side of the books —
// Receivables or Payables — oldest first with the balance after each, and their charges, each with what's left of it once
// their payments have settled the oldest first, bracketed by how far past its due date it is on a day. Payments are pooled;
// a payment or credit note on a document (I7, I1) settles that document first, and anything it can't settle there joins the
// pool. Everything is in the base currency's minor units.
export default class Settlement {
  // Each contact's lines on a side, settled, by the contact's id; with `contactId`, just theirs, with `upTo`, only the lines
  // dated by then.
  static async side(organisation: Organisation, side: PartySide, options: { contactId?: number; upTo?: string } = {}): Promise<Map<number, Settled>> {
    const query = EntryLine.query()
      .join("entries", "entries.id", "entry_lines.entry_id")
      .join("accounts", "accounts.id", "entry_lines.account_id")
      .where("entry_lines.organisation_id", organisation.id)
      .where("accounts.sub_type", side)
      .whereNotNull("entry_lines.contact_id")
      .orderBy("entries.date")
      .orderBy("entries.id")
      .orderBy("entry_lines.id");

    if(options.contactId)
      query.where("entry_lines.contact_id", options.contactId);

    if(options.upTo)
      query.where("entries.date", "<=", options.upTo);

    const rows = await query
      .selectRaw<LineRow>("entry_lines.contact_id as contact_id, entry_lines.entry_id as entry_id, entries.date as date, entries.reference as reference, entries.description as description, "
        + "accounts.name as account, entry_lines.due_date as due_date, entry_lines.base_debit as base_debit, entry_lines.base_credit as base_credit, "
        + "entries.source_type as source_type, entries.source_id as source_id")
      .get();
    const byContact = new Map<number, LineRow[]>();

    for(const row of rows)
      byContact.set(row.contact_id, [...byContact.get(row.contact_id) ?? [], row]);

    // A credit note settles the document it credits: the one its entry's source names.
    const credited = new Map((await CreditNote.query().where("organisation_id", organisation.id).selectRaw<{ id: number; document_id: number }>("id, document_id").get()).map((note) => [note.id, note.document_id] as const));

    return new Map([...byContact].map(([contactId, lines]) => [contactId, Settlement.settle(side, lines, credited)]));
  }

  // What each contact has on a side, in all: the sum of what's owed on their lines. With `contactId`, just theirs.
  static async balances(organisationId: number, side: PartySide, contactId?: number): Promise<Map<number, number>> {
    const query = EntryLine.query()
      .join("accounts", "accounts.id", "entry_lines.account_id")
      .where("entry_lines.organisation_id", organisationId)
      .where("accounts.sub_type", side)
      .whereNotNull("entry_lines.contact_id");

    if(contactId)
      query.where("entry_lines.contact_id", contactId);

    const sums = await query
      .groupBy("entry_lines.contact_id")
      .selectRaw<{ contact_id: number; net: string }>("entry_lines.contact_id as contact_id, sum(cast(entry_lines.base_debit as signed) - cast(entry_lines.base_credit as signed)) as net")
      .get();

    return new Map(sums.map((row) => [row.contact_id, (side == "Receivables" ? 1 : -1) * Number(row.net) || 0]));
  }

  // Gives each contact what they owe and are owed and whether any line names them, so a list of them doesn't ask for it one
  // by one.
  static async load(organisationId: number, contacts: readonly Contact[]): Promise<void> {
    const owes = await Settlement.balances(organisationId, "Receivables");
    const owed = await Settlement.balances(organisationId, "Payables");
    // Named by a line, or by a document, a draft's too.
    const named = new Set([
      ...(await EntryLine.query().where("organisation_id", organisationId).whereNotNull("contact_id").groupBy("contact_id").selectRaw<{ contact_id: number }>("contact_id").get()).map((row) => row.contact_id),
      ...(await Document.query().where("organisation_id", organisationId).groupBy("contact_id").selectRaw<{ contact_id: number }>("contact_id").get()).map((row) => row.contact_id),
    ]);

    for(const contact of contacts)
      contact.standing = { owes: owes.get(contact.id) ?? 0, owed: owed.get(contact.id) ?? 0, has_lines: named.has(contact.id) };
  }

  // How much of a contact's side is owed and how overdue, on a day.
  static ageing(settled: Settled | undefined, today: string): Ageing {
    const ageing: Ageing = { not_due: 0, up_to_30: 0, up_to_60: 0, up_to_90: 0, over_90: 0, total: 0 };

    for(const { left, due_date } of settled?.charges ?? []) {
      const overdue = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${due_date}T00:00:00Z`)) / DAY);

      if(overdue <= 0)
        ageing.not_due += left;
      else if(overdue <= 30)
        ageing.up_to_30 += left;
      else if(overdue <= 60)
        ageing.up_to_60 += left;
      else if(overdue <= 90)
        ageing.up_to_90 += left;
      else
        ageing.over_90 += left;
    }

    // Paid more than was charged: a credit, not yet due.
    ageing.not_due -= settled?.credit ?? 0;
    ageing.total = settled?.balance ?? 0;

    return ageing;
  }

  // What's left of a charge — the one a document's entry made — once payments have settled what they can, or 0 if there's none. A
  // contact's charges are indexed by entry the first time, so asking for each of thousands of documents isn't a search each time.
  static left(settled: Settled | undefined, entryId: number | null): number {
    if(!settled || entryId === null)
      return 0;

    let index = INDEXES.get(settled.charges);

    if(!index) {
      index = new Map(settled.charges.map((charge) => [charge.entry_id, charge.left] as const));
      INDEXES.set(settled.charges, index);
    }

    return index.get(entryId) ?? 0;
  }

  private static settle(side: PartySide, rows: readonly LineRow[], credited: ReadonlyMap<number, number>): Settled {
    const charges: Settled["charges"] = [];
    const lines: ContactLine[] = [];
    // What payments recorded on a document (I7) and its credit notes (I1) paid, by the document's id; every other payment is
    // pooled.
    const onDocument = new Map<number, number>();
    let paid = 0;
    let balance = 0;

    for(const row of rows) {
      // Owed: a debit on Receivables, a credit on Payables; a charge is the line that adds to it.
      const owed = row.base_debit - row.base_credit;
      const amount = side == "Receivables" ? owed : -owed;
      const charge = side == "Receivables" ? row.base_debit > 0 : row.base_credit > 0;

      balance += amount;

      const settles = row.source_type == "payment" ? row.source_id : row.source_type == "credit" ? credited.get(row.source_id ?? 0) ?? null : null;

      if(charge)
        charges.push({ entry_id: row.entry_id, document_id: row.source_type == "invoice" || row.source_type == "bill" ? row.source_id : null, amount, due_date: row.due_date ?? row.date, left: amount });
      else if(settles != null)
        onDocument.set(settles, (onDocument.get(settles) ?? 0) - amount);
      else
        paid -= amount;

      lines.push({ entry_id: row.entry_id, date: row.date, reference: row.reference, description: row.description, account: row.account, due_date: charge ? row.due_date : null, charged: charge ? amount : 0, paid: charge ? 0 : -amount, balance });
    }

    // A payment or credit note on a document settles that document first; anything it can't settle there joins the pool.
    for(const charge of charges) {
      const available = charge.document_id == null ? 0 : onDocument.get(charge.document_id) ?? 0;
      const used = Math.max(0, Math.min(charge.amount, available));

      if(charge.document_id != null)
        onDocument.set(charge.document_id, available - used);

      charge.left = charge.amount - used;
    }

    for(const rest of onDocument.values())
      paid += rest;

    // The pool settles the oldest charges first, as ageing does (P13).
    for(const charge of charges) {
      const used = Math.min(charge.left, paid);

      paid -= used;
      charge.left -= used;
    }

    return { charges, lines, balance, credit: paid };
  }
}

type LineRow = {
  contact_id: number;
  entry_id: number;
  date: string;
  reference: string;
  description: string;
  account: string;
  due_date: string | null;
  base_debit: number;
  base_credit: number;
  source_type: string | null;
  source_id: number | null;
};
