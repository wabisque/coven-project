import { FormRequest } from "@hex-js/hex";

// Changing the password (S13; the stub's changePassword()), as Laravel's Breeze does: the current one, which the
// controller checks, and a new one of 8 characters or more, confirmed, and not the one they have.
export default class ChangePasswordRequest extends FormRequest.rules({
  current_password: "required|string",
  password: "required|string|min:8|confirmed|different:current_password",
}) {
  override messages() {
    return {
      "current_password.required": "Enter your current password.",
      "password.min": "Use at least 8 characters.",
      "password.different": "Choose a password you aren't using now.",
    };
  }
}
