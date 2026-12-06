import { FormRequest } from "@coven-js/coven";

// Starting another organisation: its name.
export default class CreateOrganisationRequest extends FormRequest.rules({
  name: "required|string|max:255",
}) {
  protected override prepareForValidation() {
    if(typeof this.input("name") == "string")
      this.merge({ name: this.string("name").trim() });
  }

  override messages() {
    return { "name.required": "Enter the organisation's name." };
  }
}
