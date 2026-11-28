import { FormRequest, Gate, ValidationError } from "@hex-js/hex";
import Organisation from "#app/Models/Organisation";
import Roles from "#app/Support/Roles";

// Inviting someone (S9; the stub's invite()): an email and a role — admin, accountant or viewer. Only the
// organisation's owner and admins may ask, which is checked first, in its words, so someone who may not isn't
// told what's wrong with their input.
export default class InviteRequest extends FormRequest.rules({
  email: "required|string|email|max:255",
  role: "required|string",
}) {
  override async authorise() {
    await Gate.authorise("manageMembers", await Organisation.findOrFail(Number(this.route("organisation"))));

    return true;
  }

  // The email as it's kept: without the spaces around it, and in lower case.
  protected override prepareForValidation() {
    if(typeof this.input("email") == "string")
      this.merge({ email: this.string("email").trim().toLowerCase() });
  }

  override messages() {
    return { "email.email": "Enter an email address, like kofi@example.com." };
  }

  protected override passedValidation() {
    if(!(Roles.assignable() as readonly string[]).includes(this.validated("role")))
      throw new ValidationError({ role: ["Choose admin, accountant or viewer."] });
  }
}
