import { JsonResource } from "@hex-js/hex";
import type Organisation from "#app/Models/Organisation";
import BookNumbers from "#app/Support/BookNumbers";

// Settings › Books (S7, S8, I8): how journal references, invoices and credit notes are numbered — each prefix, and the
// number the next one gets, the one set or the highest used plus one — the day the books are locked up to, and the day
// they start (the opening balances', T9).
export default class BookSettingsResource extends JsonResource<Organisation> {
  override async toArray() {
    const organisation = this.resource;

    return {
      reference_prefix: organisation.reference_prefix,
      next_reference: await BookNumbers.nextReference(organisation),
      invoice_prefix: organisation.invoice_prefix,
      next_invoice: await BookNumbers.nextInvoice(organisation),
      credit_note_prefix: organisation.credit_note_prefix,
      next_credit_note: await BookNumbers.nextCreditNote(organisation),
      lock_date: organisation.lock_date,
      books_start: await BookNumbers.booksStart(organisation),
    };
  }
}
