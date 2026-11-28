import { FormRequest, Gate } from "@hex-js/hex";
import Organisation from "#app/Models/Organisation";

// Saving Settings › Books (S7, S8, I8; the stub's updateBooks()): the prefix and next number of its journal references,
// its invoices and its credit notes, and the lock date. Only the owner and admins may, checked first, in their words.
// What's wrong with it BooksController says, in the stub's words, on the field it's about: the rules here only say what
// shape it comes in.
export default class BooksRequest extends FormRequest.rules({
  reference_prefix: "nullable|string",
  next_reference: "nullable|numeric",
  invoice_prefix: "nullable|string",
  next_invoice: "nullable|numeric",
  credit_note_prefix: "nullable|string",
  next_credit_note: "nullable|numeric",
  lock_date: "nullable|string",
}) {
  override messages() {
    return {
      "next_reference.numeric": "Enter a whole number from 1.",
      "next_invoice.numeric": "Enter a whole number from 1.",
      "next_credit_note.numeric": "Enter a whole number from 1.",
    };
  }

  override async authorise() {
    await Gate.authorise("manageOrganisation", await Organisation.findOrFail(Number(this.route("organisation"))));

    return true;
  }
}
