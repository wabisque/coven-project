import { config, Mailable, URL } from "@coven-js/coven";
import type User from "#app/Models/User";

// The email confirming an account's address, in Laravel's VerifyEmail notification's words: a link to the front end's /verify-email page carrying what the API signed — the user, a hash of
// the email, when it expires (60 minutes on) and the signature — which the page posts back to `/api/verify-email/{id}/{hash}`.
export default class VerifyEmailMail extends Mailable {
  readonly name: string;
  readonly url: string;

  constructor(name: string, url: string) {
    super();
    this.name = name;
    this.url = url;
  }

  // The mail for a user, its link signed for them and their email.
  static for(user: User): VerifyEmailMail {
    const hash = user.emailHash();
    const signed = URL.temporarySignedRoute("api.verification.verify", 60, { id: user.id, hash });
    const query = new URLSearchParams(signed.split("?")[1]);
    const link = new URLSearchParams({
      id: String(user.id),
      hash,
      expires: query.get("expires") ?? "",
      signature: query.get("signature") ?? "",
    });

    return new VerifyEmailMail(user.name, `${config("app.frontendUrl")}/verify-email?${link}`);
  }

  build() {
    this.subject(`Confirm your email address for ${config("app.name")}`)
      .greeting(`Hello ${this.name},`)
      .line("Please click the button below to confirm your email address.")
      .action("Confirm email address", this.url)
      .line("This link will expire in 60 minutes.")
      .line("If you did not create an account, no further action is required.");
  }
}
