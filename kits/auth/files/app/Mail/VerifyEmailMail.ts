import { config, Mailable, URL } from "@coven-js/coven";
import type User from "#app/Models/User";

// The email confirming an account's address, in Laravel's VerifyEmail notification's words: a link to
// the app's /verify-email page carrying what the API signed — the user, a hash of the email, when it expires (60
// minutes on) and the signature — which the page posts back to `/api/verify-email/{id}/{hash}`. When
// someone asks to change their email, the same mail goes to the new address, its link making it theirs.
export default class VerifyEmailMail extends Mailable {
  readonly name: string;
  readonly url: string;
  readonly changing: boolean;

  constructor(name: string, url: string, changing = false) {
    super();
    this.name = name;
    this.url = url;
    this.changing = changing;
  }

  // The mail for a user, its link signed for them and their email — or, given one, for the new email waiting.
  static for(user: User, email: string = user.email): VerifyEmailMail {
    const hash = user.emailHash(email);
    const signed = URL.temporarySignedRoute("api.verification.verify", 60, { id: user.id, hash });
    const query = new URLSearchParams(signed.split("?")[1]);
    const link = new URLSearchParams({
      id: String(user.id),
      hash,
      expires: query.get("expires") ?? "",
      signature: query.get("signature") ?? "",
    });

    return new VerifyEmailMail(user.name, `${config("app.frontendUrl")}/verify-email?${link}`, email != user.email);
  }

  build() {
    this.subject(this.changing ? `Confirm your new email address for ${config("app.name")}` : `Confirm your email address for ${config("app.name")}`)
      .greeting(`Hello ${this.name},`)
      .line(this.changing
        ? "Please click the button below to make this your email address. Until you do, you sign in with the one you have."
        : "Please click the button below to confirm your email address.")
      .action("Confirm email address", this.url)
      .line("This link will expire in 60 minutes.")
      .line(this.changing
        ? "If you did not ask to change your email address, no further action is required."
        : "If you did not create an account, no further action is required.");
  }
}
