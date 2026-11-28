import { FormRequest } from "@hex-js/hex";
import Currencies from "#app/Support/Currencies";

// Starting another organisation (S12; the stub's createOrganization()): its name and base currency (D5).
export default class CreateOrganisationRequest extends FormRequest.rules({
  name: "required|string|max:255",
  currency: `required|string|${Currencies.rule}` as const,
}) {
  protected override prepareForValidation() {
    if(typeof this.input("name") == "string")
      this.merge({ name: this.string("name").trim() });
  }

  override messages() {
    return {
      "name.required": "Enter the organisation's name.",
      "currency.required": "Choose one of the currencies listed.",
      "currency.in": "Choose one of the currencies listed.",
    };
  }
}
