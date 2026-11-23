import { FormRequest, rules } from "@hex-js/hex";

// Asking for a password reset link (Ledger's forgot-password page; the stub's requestReset()): an email.
export default class PasswordResetLinkRequest extends FormRequest {
  rules() {
    return rules({ email: "required|string|email|max:255" });
  }
}
