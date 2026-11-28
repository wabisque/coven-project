import { FormRequest, Gate } from "@hex-js/hex";
import Organisation from "#app/Models/Organisation";
import type { DocumentInput } from "#app/Support/internal";

// Saving a bill or a draft of one (I2, I6, I8; the stub's createBill() and updateBill()): its supplier, the supplier's own number for it, day and due
// day, whether its prices include tax, its lines and notes. Those who record may ask — checked first, in the stub's words,
// so a viewer isn't told what's wrong with it. What's wrong with it Documents says, in the stub's words, on the field it's
// about; the rules here say only that it comes with lines as a list.
export default class BillRequest extends FormRequest.rules({
  lines: "nullable|array",
}) {
  override async authorise() {
    await Gate.authorise("record", await Organisation.findOrFail(Number(this.route("organisation"))));

    return true;
  }

  // What was sent, each missing part its empty.
  document(): DocumentInput {
    const lines = this.input("lines");

    return {
      contact_id: this.input("contact_id") == null ? null : Number(this.input("contact_id")),
      date: String(this.input("date") ?? ""),
      due_date: String(this.input("due_date") ?? ""),
      prices_include_tax: this.input("prices_include_tax") === true,
      notes: String(this.input("notes") ?? ""),
      number: this.input("number") == null ? null : String(this.input("number")),
      lines: (Array.isArray(lines) ? lines : []).map((line: Record<string, unknown>) => ({
        description: String(line.description ?? ""),
        account_id: line.account_id == null ? null : Number(line.account_id),
        quantity: Number(line.quantity),
        price: Number(line.price),
        tax_rate_id: line.tax_rate_id == null ? null : Number(line.tax_rate_id),
      })),
    };
  }
}
