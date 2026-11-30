import { FormRequest } from "@coven-js/coven";

// Registering: a name, an email and a password of 8 characters or more, confirmed (`password_confirmation`).
export default class RegisterRequest extends FormRequest.rules({
  name: "required|string|max:255",
  email: "required|string|email|max:255",
  password: "required|string|min:8|confirmed",
}) {}
