import type { Request } from "@hex-js/hex";

// Asking for a password reset link (Ledger's forgot-password page; the stub's requestReset()), as Laravel's
// PasswordResetLinkController: an email, required and valid, then 204 — the same answer whether or not there's
// an account with it, so the page can't be used to find out who has one. The link is mailed once there are
// accounts and mail.
export default class PasswordResetLinkController {
  async store(request: Request) {
    await request.validate({ email: "required|string|email|max:255" });

    return null;
  }
}
