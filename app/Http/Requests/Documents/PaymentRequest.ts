import { FormRequest, Gate } from "@hex-js/hex";
import Organisation from "#app/Models/Organisation";
import type { PaymentInput } from "#app/Support/internal";

// Recording a payment on an invoice or bill (I7; the stub's recordPayment()): the day, the amount, the cash or bank account
// and an optional reference. Those who record may ask, checked first, in the stub's words. What's wrong with it Payments
// says, in the stub's words, on the field it's about.
export default class PaymentRequest extends FormRequest.rules({
  reference: "nullable|string",
}) {
  override async authorise() {
    await Gate.authorise("record", await Organisation.findOrFail(Number(this.route("organisation"))));

    return true;
  }

  // What was sent, each missing part its empty.
  payment(): PaymentInput {
    return {
      date: String(this.input("date") ?? ""),
      amount: Number(this.input("amount")),
      account_id: this.input("account_id") == null ? null : Number(this.input("account_id")),
      reference: String(this.input("reference") ?? ""),
    };
  }
}
