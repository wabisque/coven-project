import { FormRequest, rules } from "@hex-js/hex";

// Setting a new password from a reset link (A5; the stub's resetPassword()): the link's token and email, and a
// new password of 8 characters or more, confirmed.
export default class NewPasswordRequest extends FormRequest {
  rules() {
    return rules({
      token: "required|string",
      email: "required|string|email",
      password: "required|string|min:8|confirmed",
    });
  }
}
