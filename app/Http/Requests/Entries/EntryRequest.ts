import { FormRequest, Gate } from "@hex-js/hex";
import Organisation from "#app/Models/Organisation";
import type { EntryInput } from "#app/Support/internal";

// Recording or changing a journal entry (T1–T5; the stub's createEntry() and updateEntry()): its day, reference and
// description, the rate when a line is on an account in another currency (T4), and its lines. Those who record may ask —
// the owner, admins and accountants — checked first, in the stub's words, so a viewer isn't told what's wrong with the
// entry. What's wrong with it Journal says, in the stub's words, on the field it's about; the rules here only say what
// shape it comes in.
export default class EntryRequest extends FormRequest.rules({
  date: "nullable|string",
  reference: "nullable|string|max:50",
  description: "nullable|string|max:255",
  rate: "nullable|numeric",
  lines: "required|array",
  "lines.*.account_id": "nullable|integer",
  "lines.*.memo": "nullable|string|max:255",
  "lines.*.debit": "nullable|numeric",
  "lines.*.credit": "nullable|numeric",
  "lines.*.contact_id": "nullable|integer",
  "lines.*.due_date": "nullable|string",
}) {
  override async authorise() {
    await Gate.authorise("record", await Organisation.findOrFail(Number(this.route("organisation"))));

    return true;
  }

  override messages() {
    return {
      "lines.required": "An entry needs at least two lines.",
      "lines.array": "An entry needs at least two lines.",
      "lines.*.account_id.integer": "Choose an account for each line.",
      "lines.*.debit.numeric": "Each line needs a debit or a credit.",
      "lines.*.credit.numeric": "Each line needs a debit or a credit.",
      "rate.numeric": "Enter the rate as a number.",
    };
  }

  // What was sent as Journal checks it, each missing part its empty.
  entry(): EntryInput {
    const lines = this.input("lines");

    return {
      date: String(this.input("date") ?? ""),
      reference: String(this.input("reference") ?? ""),
      description: String(this.input("description") ?? ""),
      rate: this.input("rate") == null ? null : Number(this.input("rate")),
      lines: (Array.isArray(lines) ? lines : []).map((line: Record<string, unknown>) => ({
        account_id: line.account_id == null ? null : Number(line.account_id),
        memo: String(line.memo ?? ""),
        debit: Number(line.debit ?? 0),
        credit: Number(line.credit ?? 0),
        contact_id: line.contact_id == null ? null : Number(line.contact_id),
        due_date: line.due_date == null ? null : String(line.due_date),
      })),
    };
  }
}
