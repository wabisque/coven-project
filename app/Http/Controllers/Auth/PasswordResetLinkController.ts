import type { Request } from "@hex-js/hex";
import { config, Mail, Password } from "@hex-js/hex";
import ResetPasswordMail from "#app/Mail/ResetPasswordMail";

// Asking for a password reset link (Ledger's forgot-password page; the stub's requestReset()), as Laravel's
// PasswordResetLinkController: an email, required and valid; a link mailed when there's an account with it —
// to Ledger's /reset-password page, with the token and the email — unless one was asked for in the last minute.
// Then 204, whichever it was (A5), so the page can't be used to find out who has an account.
export default class PasswordResetLinkController {
  async store(request: Request) {
    const { email } = await request.validate({ email: "required|string|email|max:255" });

    await Password.sendResetLink({ email }, async (user, token) => {
      const query = new URLSearchParams({ token, email: user.email });

      const url = `${config("app.frontendUrl")}/reset-password?${query}`;

      await Mail.to(user).send(new ResetPasswordMail(user.name, url));
    });

    return null;
  }
}
