import { FormRequest } from "@hex-js/hex";

// Saving Profile's details (S13; the stub's updateProfile()): a name and an email, the email as it's kept — without
// the spaces around it, in lower case. A new one waits for its link (S3); the one someone else has is the
// controller's to refuse.
export default class UpdateProfileRequest extends FormRequest.rules({
  name: "required|string|max:255",
  email: "required|string|email|max:255",
}) {
  protected override prepareForValidation() {
    this.merge({
      ...(typeof this.input("name") == "string" ? { name: this.string("name").trim() } : {}),
      ...(typeof this.input("email") == "string" ? { email: this.string("email").trim().toLowerCase() } : {}),
    });
  }

  override messages() {
    return {
      "name.required": "Enter your name.",
      "email.required": "Enter your email.",
      "email.email": "Enter an email address, like ama@example.com.",
    };
  }
}
