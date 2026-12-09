import { FormRequest } from "@coven-js/coven";

// Setting a new password from a reset link: the link's token and email, and a
// new password of 8 characters or more, confirmed.
export default class ResetPasswordRequest extends FormRequest.rules({
  token: "required|string",
  email: "required|string|email",
  password: "required|string|min:8|confirmed",
}) {}
