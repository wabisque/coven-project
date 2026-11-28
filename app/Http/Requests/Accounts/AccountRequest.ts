import { FormRequest, Gate } from "@hex-js/hex";
import Organisation from "#app/Models/Organisation";
import Currencies from "#app/Support/Currencies";

// Adding or changing an account (G2, G4, G7; the stub's createAccount() and updateAccount()): its type and sub-type,
// name, optional code, currency, description and, for a balance-sheet account that isn't cash or bank, where its cash
// goes (P11). Only those who record may ask — the owner, admins and accountants — which is checked first, in the
// stub's words, so a viewer isn't told what's wrong with their input. What depends on the chart itself — the name and
// code being the organisation's own, a sub-type of the type, a currency, an account with entries — the controller
// checks.
export default class AccountRequest extends FormRequest.rules({
  type: "required|string|in:asset,liability,equity,income,expense",
  sub_type: "required|string|max:50",
  name: "required|string|max:255",
  code: "nullable|string|max:20",
  currency: `required|string|${Currencies.rule}` as const,
  description: "nullable|string|max:500",
  cash_flow: "nullable|string|in:operating,investing,financing",
}) {
  override async authorise() {
    await Gate.authorise("record", await Organisation.findOrFail(Number(this.route("organisation"))));

    return true;
  }

  // As they're kept: trimmed, an empty code none.
  protected override prepareForValidation() {
    const text = (name: string) => typeof this.input(name) == "string" ? this.string(name).trim() : this.input(name);

    this.merge({
      name: text("name"),
      code: text("code") === "" ? null : text("code"),
      description: text("description") ?? "",
    });
  }

  override messages() {
    return {
      "name.required": "Enter the account's name.",
      "type.required": "Choose a type.",
      "type.in": "Choose a type.",
      "sub_type.required": "Choose one of the type's sub-types.",
      "currency.required": "Choose one of the currencies listed.",
      "currency.in": "Choose one of the currencies listed.",
      "cash_flow.in": "Only a balance-sheet account that isn't cash or bank has a cash-flow class.",
    };
  }
}
