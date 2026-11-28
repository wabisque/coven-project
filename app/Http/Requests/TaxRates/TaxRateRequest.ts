import { FormRequest, Gate } from "@hex-js/hex";
import Organisation from "#app/Models/Organisation";

// Adding or changing a tax rate (I3; the stub's createTaxRate() and updateTaxRate()): a name, its percentage in
// hundredths of a percent, the Tax account its tax goes to, and whether it's the default. Only the owner and admins may
// ask, checked first in their words. What depends on the other rates and the chart — a name of its own, a Tax account,
// a percentage fixed once lines use it, the default — the controller checks.
export default class TaxRateRequest extends FormRequest.rules({
  name: "required|string|max:255",
  rate: "required|integer|between:0,10000",
  account_id: "nullable|integer",
  is_default: "required|boolean",
}) {
  override async authorise() {
    await Gate.authorise("manageOrganisation", await Organisation.findOrFail(Number(this.route("organisation"))));

    return true;
  }

  protected override prepareForValidation() {
    if(typeof this.input("name") == "string")
      this.merge({ name: this.string("name").trim() });
  }

  override messages() {
    return {
      "name.required": "Enter the rate's name.",
      "rate.required": "Enter a percentage from 0 to 100, to at most two places.",
      "rate.integer": "Enter a percentage from 0 to 100, to at most two places.",
      "rate.between": "Enter a percentage from 0 to 100, to at most two places.",
    };
  }
}
