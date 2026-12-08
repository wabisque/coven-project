import type { Request } from "@coven-js/coven";
import { Auth, AuthenticationError, config, Hash, HttpError, Log, Mail, Password, QueryError, ValidationError } from "@coven-js/coven";
import ForgotPasswordRequest from "#app/Http/Requests/ForgotPasswordRequest";
import LoginRequest from "#app/Http/Requests/LoginRequest";
import RegisterRequest from "#app/Http/Requests/RegisterRequest";
import ResetPasswordRequest from "#app/Http/Requests/ResetPasswordRequest";
import UserResource from "#app/Http/Resources/UserResource";
import ResetPasswordMail from "#app/Mail/ResetPasswordMail";
import VerifyEmailMail from "#app/Mail/VerifyEmailMail";
import User from "#app/Models/User";

// Everything about who is signed in, one action each (the routes are in routes/api.ts): registering, signing in and out, the signed-in user, a forgotten password, and an email's
// confirmation. `requests` names the form request an action takes, which checks what's sent before the action runs. This is the API a front end's sign-in pages call, on the session —
// the front end asks `GET /api/csrf-cookie` first, and sends the XSRF-TOKEN it sets back as X-XSRF-TOKEN, as Laravel's Sanctum has a single-page app do.
export default class AuthenticationController {
  static readonly requests = {
    register: RegisterRequest,
    login: LoginRequest,
    forgotPassword: ForgotPasswordRequest,
    resetPassword: ResetPasswordRequest,
  };

  // Makes the account, signs them in and mails the link that confirms their email (which restricts nothing until you add the `verified` middleware to a route). If the mail can't be sent
  // they're registered all the same, the failure logged, and the link can be sent again. 201, with the user.
  async register(request: RegisterRequest) {
    const input = request.validated();

    if(await User.where("email", input.email).exists())
      throw AuthenticationController.emailTaken();

    const user = await User.create({ name: input.name, email: input.email, password: await Hash.make(input.password) }).catch((error: unknown) => {
      throw error instanceof QueryError && error.code == "ER_DUP_ENTRY" ? AuthenticationController.emailTaken() : error;
    });

    await Mail.to(user).queue(VerifyEmailMail.for(user)).catch((error: unknown) => {
      Log.error(`The confirmation mail to ${user.email} wasn't sent`, { user: user.id, exception: error });
    });
    await Auth.login(user);

    return new UserResource(await user.refresh()).status(201);
  }

  // Signs in by email and password (LoginRequest checks them, and counts the wrong tries). The user.
  async login(request: LoginRequest) {
    await request.authenticate();

    return new UserResource(await AuthenticationController.signedIn(request));
  }

  // Signs out: the session emptied, with a new CSRF token. 204.
  async logout(request: Request) {
    await Auth.logout();
    request.session().invalidate();

    return null;
  }

  // The signed-in user (`GET /api/user`): what a front end asks for as it starts.
  async user(request: Request) {
    return new UserResource(await AuthenticationController.signedIn(request));
  }

  // Mails a link to set a new password, when there's an account with the email — to the front end's /reset-password page, with the token and the email — unless one was asked for in the
  // last minute. 204 whichever it was, so this can't be used to find out who has an account.
  async forgotPassword(request: ForgotPasswordRequest) {
    const email = request.validated("email");

    await Password.sendResetLink({ email }, async (user, token) => {
      const query = new URLSearchParams({ token, email: user.email });

      await Mail.to(user).queue(new ResetPasswordMail(user.name, `${config("app.frontendUrl")}/reset-password?${query}`));
    });

    return null;
  }

  // Sets a new password from a reset link's token and email. When the token is theirs and hasn't expired the password changes — signing every session of theirs out — and the token's gone: 204.
  // Otherwise 422, saying why, on `email`.
  async resetPassword(request: ResetPasswordRequest) {
    const { token, email, password } = request.validated();
    const status = await Password.reset({ email, token, password }, async (user, chosen) => {
      await user.update({ password: await Hash.make(chosen) });
    });

    if(status != Password.PASSWORD_RESET)
      throw new ValidationError({ email: [Password.messages[status]] });

    return null;
  }

  // Confirms an email from its link: the front end's /verify-email page posts what the link carried. Its signature (the `signed` middleware) proves the app sent it, for that user and that
  // email, so it confirms whoever opens it, signed in or not. A user or an email that's changed since: 403. Already confirmed, or confirmed now: 204.
  async verifyEmail(_request: Request, params: { id: string; hash: string }) {
    const user = await User.find(Number(params.id));

    if(!user || user.emailHash() != params.hash)
      throw new HttpError(403, "This confirmation link isn't valid.");

    if(!user.verified)
      await user.update({ email_verified_at: new Date() });

    return null;
  }

  // Mails the confirmation link again, to the signed-in user: nothing to send once it's confirmed. 204.
  async resendVerification(request: Request) {
    const user = await AuthenticationController.signedIn(request);

    if(!user.verified)
      await Mail.to(user).queue(VerifyEmailMail.for(user));

    return null;
  }

  // The user the request has signed in, or a 401: the routes that call it are behind `auth`, so this is only what tells TypeScript so.
  private static async signedIn(request: Request) {
    const user = await request.user();

    if(!user)
      throw new AuthenticationError();

    return user;
  }

  private static emailTaken() {
    return new ValidationError({ email: ["An account with this email already exists."] });
  }
}
