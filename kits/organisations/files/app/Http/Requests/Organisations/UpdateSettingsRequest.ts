import { FormRequest, Gate } from "@coven-js/coven";
import Organisation from "#app/Models/Organisation";

// Saving an organisation's settings: its name. Only its owner and admins may, which is checked first, in their words, so someone who may not isn't told what's wrong with their input.
export default class UpdateSettingsRequest extends FormRequest.rules({
  name: "required|string|max:255",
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
    return { "name.required": "Enter the organisation's name." };
  }
}
