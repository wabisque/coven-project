import { FormRequest, Gate } from "@hex-js/hex";
import Organisation from "#app/Models/Organisation";
import type { CreditNoteInput } from "#app/Support/internal";

// Crediting an invoice or a bill (I1; the stub's createCreditNote() and createSupplierCreditNote()): the day, why (printed on
// it), how much of each line's quantity — the lines named by their place on the document — and, for a bill, the supplier's
// own number for their credit note. Those who record may ask, checked first, in the stub's words. What's wrong with it
// CreditNotes says, in the stub's words, on the field it's about.
export default class CreditNoteRequest extends FormRequest.rules({
  lines: "nullable|array",
}) {
  override async authorise() {
    await Gate.authorise("record", await Organisation.findOrFail(Number(this.route("organisation"))));

    return true;
  }

  // What was sent, each missing part its empty.
  credit(): CreditNoteInput {
    const lines = this.input("lines");

    return {
      date: String(this.input("date") ?? ""),
      reason: String(this.input("reason") ?? ""),
      number: this.input("number") == null ? null : String(this.input("number")),
      lines: (Array.isArray(lines) ? lines : []).map((line: Record<string, unknown>) => ({ line: Number(line.line), quantity: Number(line.quantity) })),
    };
  }
}
