import { config, Mail, Password } from "@coven-js/coven";
import PasswordResetLinkRequest from "#app/Http/Requests/Auth/PasswordResetLinkRequest";
import ResetPasswordMail from "#app/Mail/ResetPasswordMail";

// Asking for a password reset link (the front end's forgot-password page), as Laravel's
// PasswordResetLinkController: an email (PasswordResetLinkRequest); a link mailed when there's an account with it —
// to the app's /reset-password page, with the token and the email — unless one was asked for in the last minute.
// Then 204, whichever it was, so the page can't be used to find out who has an account.
export default class PasswordResetLinkController {
  static readonly requests = { store: PasswordResetLinkRequest };

  async store(request: PasswordResetLinkRequest) {
    const email = request.validated("email");

    await Password.sendResetLink({ email }, async (user, token) => {
      const query = new URLSearchParams({ token, email: user.email });

      const url = `${config("app.frontendUrl")}/reset-password?${query}`;

      await Mail.to(user).queue(new ResetPasswordMail(user.name, url));
    });

    return null;
  }
}
