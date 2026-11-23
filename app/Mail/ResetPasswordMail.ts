import { Mailable } from "@hex-js/hex";

// The email a password reset link comes in (S5's forgot-password, A5), in Laravel's ResetPassword notification's
// words: the link to Ledger's /reset-password page, lasting 60 minutes.
export default class ResetPasswordMail extends Mailable {
  readonly name: string;
  readonly url: string;

  constructor(name: string, url: string) {
    super();
    this.name = name;
    this.url = url;
  }

  build() {
    this.subject("Reset your Ledger password")
      .greeting(`Hello ${this.name},`)
      .line("You're receiving this email because we received a password reset request for your account.")
      .action("Reset password", this.url)
      .line("This password reset link will expire in 60 minutes.")
      .line("If you did not request a password reset, no further action is required.");
  }
}
