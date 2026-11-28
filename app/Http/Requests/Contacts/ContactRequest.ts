import { FormRequest, Gate } from "@hex-js/hex";
import Organisation from "#app/Models/Organisation";

// Adding or changing a contact (K1; the stub's createContact() and updateContact()): a name, whether they're a
// customer, a supplier or both, an email, phone, address and TIN (all optional), the days they're given to pay (K4) and
// notes. Those who record may ask — the owner, admins and accountants — checked first in the stub's words. A name of
// its own, and a kind their lines allow, the controller checks.
export default class ContactRequest extends FormRequest.rules({
  name: "required|string|max:255",
  kind: "required|string|in:customer,supplier,both",
  email: "nullable|string|email|max:255",
  phone: "nullable|string|max:50",
  address: "nullable|string|max:500",
  tin: "nullable|string|max:50|regex:/^[A-Z0-9-]+$/",
  terms: "required|integer|between:0,365",
  notes: "nullable|string|max:5000",
}) {
  override async authorise() {
    await Gate.authorise("record", await Organisation.findOrFail(Number(this.route("organisation"))));

    return true;
  }

  // As they're kept: trimmed, the TIN in capitals as tax documents write it.
  protected override prepareForValidation() {
    const text = (name: string) => typeof this.input(name) == "string" ? this.string(name).trim() : this.input(name);

    this.merge({
      name: text("name"),
      email: text("email"),
      phone: text("phone"),
      address: text("address"),
      notes: text("notes"),
      tin: typeof this.input("tin") == "string" ? this.string("tin").trim().toUpperCase() : this.input("tin"),
    });
  }

  override messages() {
    return {
      "name.required": "Enter the contact's name.",
      "kind.required": "Choose customer, supplier or both.",
      "kind.in": "Choose customer, supplier or both.",
      "email.email": "Enter an email like name@company.com.",
      "tin.regex": "Enter the TIN as on their tax documents, e.g. C0001234567 or GHA-123456789-0.",
      "terms.required": "Enter a whole number of days, from 0 to 365.",
      "terms.integer": "Enter a whole number of days, from 0 to 365.",
      "terms.between": "Enter a whole number of days, from 0 to 365.",
    };
  }
}
