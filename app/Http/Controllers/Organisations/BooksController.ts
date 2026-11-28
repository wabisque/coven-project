import { Gate, ValidationError } from "@hex-js/hex";
import BooksRequest from "#app/Http/Requests/Books/BooksRequest";
import BookSettingsResource from "#app/Http/Resources/BookSettingsResource";
import BookNumbers from "#app/Support/BookNumbers";
import type CurrentOrganisation from "#app/Support/CurrentOrganisation";
import Journal from "#app/Support/Journal";
import Today from "#app/Support/Today";

// Settings › Books (S7, S8, I8; the stub's bookSettings() and updateBooks()), for the owner and admins: how journal
// references, invoices and credit notes are numbered, and the lock date. Read, and saved as a whole, answered with them
// as they now are. The stub's rules in its words, each on its field.
export default class BooksController {
  static readonly requests = { update: BooksRequest };

  private readonly current: CurrentOrganisation;

  constructor(current: CurrentOrganisation) {
    this.current = current;
  }

  async show() {
    await Gate.authorise("manageOrganisation", this.current.organisation);

    return new BookSettingsResource(this.current.organisation);
  }

  async update(request: BooksRequest) {
    const organisation = this.current.organisation;
    const prefix = String(request.input("reference_prefix") ?? "").trim();
    const invoicePrefix = String(request.input("invoice_prefix") ?? "").trim();
    const creditPrefix = String(request.input("credit_note_prefix") ?? "").trim();
    const lockDate = request.input("lock_date") == null || request.input("lock_date") === "" ? null : String(request.input("lock_date"));
    const next = (name: string) => request.input(name) == null ? Number.NaN : Number(request.input(name));
    const refuse = (field: string, message: string) => new ValidationError({ [field]: [message] });
    const same = (a: string, b: string) => a.toUpperCase() == b.toUpperCase();

    if(!BookNumbers.isPrefix(prefix))
      throw refuse("reference_prefix", "Use 1 to 8 letters, digits or dashes.");

    if(!isNextNumber(next("next_reference")))
      throw refuse("next_reference", "Enter a whole number from 1.");

    // An invoice's entry takes the invoice's number as its reference (I5), so each kind has a prefix of its own.
    if(!BookNumbers.isPrefix(invoicePrefix))
      throw refuse("invoice_prefix", "Use 1 to 8 letters, digits or dashes.");

    if(same(invoicePrefix, prefix))
      throw refuse("invoice_prefix", "Use a prefix of its own, not journal entries'.");

    if(!isNextNumber(next("next_invoice")))
      throw refuse("next_invoice", "Enter a whole number from 1.");

    if(!BookNumbers.isPrefix(creditPrefix))
      throw refuse("credit_note_prefix", "Use 1 to 8 letters, digits or dashes.");

    if(same(creditPrefix, prefix) || same(creditPrefix, invoicePrefix))
      throw refuse("credit_note_prefix", "Use a prefix of its own, not journal entries' or invoices'.");

    if(!isNextNumber(next("next_credit_note")))
      throw refuse("next_credit_note", "Enter a whole number from 1.");

    const reference = BookNumbers.written(prefix, next("next_reference"));

    if(await organisation.related("entries").where("reference", reference).exists())
      throw refuse("next_reference", `${reference} is already an entry's reference.`);

    const invoiceNumber = BookNumbers.written(invoicePrefix, next("next_invoice"));

    if(await organisation.related("documents").where("kind", "invoice").where("number", invoiceNumber).exists())
      throw refuse("next_invoice", `${invoiceNumber} is already an invoice's number.`);

    const creditNumber = BookNumbers.written(creditPrefix, next("next_credit_note"));

    if(await organisation.related("creditNotes").where("kind", "invoice").where("number", creditNumber).exists())
      throw refuse("next_credit_note", `${creditNumber} is already a credit note's number.`);

    if(lockDate !== null && (!Journal.isDay(lockDate) || lockDate > Today.date()))
      throw refuse("lock_date", "Choose a day that isn't after today.");

    await organisation.update({
      reference_prefix: prefix,
      next_reference: next("next_reference"),
      invoice_prefix: invoicePrefix,
      next_invoice: next("next_invoice"),
      credit_note_prefix: creditPrefix,
      next_credit_note: next("next_credit_note"),
      lock_date: lockDate,
    });

    return new BookSettingsResource(organisation);
  }
}

function isNextNumber(number: number): boolean {
  return Number.isInteger(number) && number >= 1;
}
