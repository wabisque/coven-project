import { FormRequest, Gate } from "@hex-js/hex";
import Organisation from "#app/Models/Organisation";
import Currencies from "#app/Support/Currencies";
import { TAX_NUMBER } from "#app/Http/internal";

// Saving an organisation's settings (S14, I9; the stub's updateOrganization()): its name, base currency, the month
// its fiscal year starts in, and what heads its invoices and credit notes — an address, phone, email, TIN and VAT
// registration number, any of which may be empty. Only its owner and admins may, which is checked first, in
// their words, so someone who may not isn't told what's wrong with their input. A currency that differs is
// refused once the organisation has transactions, which the controller checks (D5).
export default class UpdateSettingsRequest extends FormRequest.rules({
  name: "required|string|max:255",
  currency: `required|string|${Currencies.rule}` as const,
  fiscal_year_start: "required|integer|between:1,12",
  address: "nullable|string|max:500",
  phone: "nullable|string|max:50",
  email: "nullable|string|email|max:255",
  tin: `nullable|string|max:50|${TAX_NUMBER}` as const,
  vat_number: `nullable|string|max:50|${TAX_NUMBER}` as const,
}) {
  override async authorise() {
    await Gate.authorise("manageOrganisation", await Organisation.findOrFail(Number(this.route("organisation"))));

    return true;
  }

  // As they're kept: trimmed, the tax numbers in capitals as tax documents write them, an empty email nothing.
  protected override prepareForValidation() {
    const text = (name: string) => typeof this.input(name) == "string" ? this.string(name).trim() : this.input(name);

    this.merge({
      name: text("name"),
      address: text("address"),
      phone: text("phone"),
      email: text("email") === "" ? null : text("email"),
      tin: typeof this.input("tin") == "string" ? this.string("tin").trim().toUpperCase() : this.input("tin"),
      vat_number: typeof this.input("vat_number") == "string" ? this.string("vat_number").trim().toUpperCase() : this.input("vat_number"),
    });
  }

  override messages() {
    return {
      "name.required": "Enter the organisation's name.",
      "currency.required": "Choose one of the currencies listed.",
      "currency.in": "Choose one of the currencies listed.",
      "fiscal_year_start.required": "Choose a month.",
      "fiscal_year_start.integer": "Choose a month.",
      "fiscal_year_start.between": "Choose a month.",
      "email.email": "Enter an email like name@company.com.",
      "tin.regex": "Enter the TIN as on your tax documents, e.g. C0001234567 or GHA-123456789-0.",
      "vat_number.regex": "Enter the VAT registration number as GRA gave it: letters, digits and hyphens.",
    };
  }
}
