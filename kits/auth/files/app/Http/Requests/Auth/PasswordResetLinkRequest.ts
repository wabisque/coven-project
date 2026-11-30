import { FormRequest } from "@coven-js/coven";

// Asking for a password reset link (the front end's forgot-password page): an email.
export default class PasswordResetLinkRequest extends FormRequest.rules({ email: "required|string|email|max:255" }) {}
