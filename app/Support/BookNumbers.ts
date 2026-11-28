import Entry from "#app/Models/Entry";
import type Organisation from "#app/Models/Organisation";

// How an organisation numbers what it records (S8, I8): a prefix, and the number the next one gets. A next number that
// hasn't been set is the highest used plus one, so it follows what's recorded; one that has holds until a number reaches
// it, then moves past. Numbers are padded to four digits ("JE-0042").
export default class BookNumbers {
  // A prefix for references and numbers: 1 to 8 letters, digits or dashes.
  static isPrefix(text: string): boolean {
    return /^[A-Za-z0-9-]{1,8}$/.test(text);
  }

  // A number's place in a prefix: "JE-0042" is 42 with "JE-"; anything else is none.
  static numberIn(text: string, prefix: string): number | null {
    const number = text.startsWith(prefix) ? Number(text.slice(prefix.length)) : Number.NaN;

    return Number.isInteger(number) ? number : null;
  }

  // The reference as written: the prefix and the number to four digits.
  static written(prefix: string, number: number): string {
    return `${prefix}${String(number).padStart(4, "0")}`;
  }

  // The journal's next number: the one set, or the highest used plus one.
  static async nextReference(organisation: Organisation): Promise<number> {
    if(organisation.next_reference !== null)
      return organisation.next_reference;

    const references = await organisation.related("entries").where("reference", "like", `${organisation.reference_prefix.replace(/[\\%_]/g, "\\$&")}%`).pluck("reference");
    const used = references.flatMap((reference) => BookNumbers.numberIn(reference, organisation.reference_prefix) ?? []);

    return Math.max(0, ...used) + 1;
  }

  // The next invoice's and credit note's numbers (I8): the one set, or the highest issued plus one.
  static async nextInvoice(organisation: Organisation): Promise<number> {
    if(organisation.next_invoice !== null)
      return organisation.next_invoice;

    const numbers = await organisation.related("documents").where("kind", "invoice").where("number", "like", `${organisation.invoice_prefix.replace(/[\\%_]/g, "\\$&")}%`).pluck("number");

    return Math.max(0, ...numbers.flatMap((number) => number === null ? [] : BookNumbers.numberIn(number, organisation.invoice_prefix) ?? [])) + 1;
  }

  static async nextCreditNote(organisation: Organisation): Promise<number> {
    if(organisation.next_credit_note !== null)
      return organisation.next_credit_note;

    const numbers = await organisation.related("creditNotes").where("kind", "invoice").where("number", "like", `${organisation.credit_note_prefix.replace(/[\\%_]/g, "\\$&")}%`).pluck("number");

    return Math.max(0, ...numbers.flatMap((number) => BookNumbers.numberIn(number, organisation.credit_note_prefix) ?? [])) + 1;
  }

  // The reference the next entry is offered (S8).
  static async suggestedReference(organisation: Organisation): Promise<string> {
    return BookNumbers.written(organisation.reference_prefix, await BookNumbers.nextReference(organisation));
  }

  // After an entry's recorded with the prefix and a number at or past the next one set, the next moves past it. With none
  // set, the next follows the highest used anyway.
  static async advance(organisation: Organisation, reference: string): Promise<void> {
    const number = BookNumbers.numberIn(reference, organisation.reference_prefix);

    if(organisation.next_reference !== null && number !== null && number >= organisation.next_reference)
      await organisation.update({ next_reference: number + 1 });
  }

  // The day the books start: the opening entry's, if there is one (T9).
  static async booksStart(organisation: Organisation): Promise<string | null> {
    const opening = await Entry.where("organisation_id", organisation.id).where("is_opening", 1).first();

    return opening?.date ?? null;
  }
}
