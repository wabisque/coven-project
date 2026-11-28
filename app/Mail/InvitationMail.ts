import { config, Mailable } from "@hex-js/hex";
import type Invitation from "#app/Models/Invitation";

// The email inviting someone to an organisation (S9): a link to Ledger's /invite page carrying the token, which
// the page reads back from `/api/invitations/{token}`. It lasts seven days.
export default class InvitationMail extends Mailable {
  readonly inviter: string;
  readonly organisation: string;
  readonly role: string;
  readonly url: string;

  constructor(inviter: string, organisation: string, role: string, url: string) {
    super();
    this.inviter = inviter;
    this.organisation = organisation;
    this.role = role;
    this.url = url;
  }

  // The mail for an invitation, its link carrying the token made with it.
  static for(invitation: Invitation, token: string, inviter: string, organisation: string): InvitationMail {
    const link = new URLSearchParams({ token });

    return new InvitationMail(inviter, organisation, invitation.role, `${config("app.frontendUrl")}/invite?${link}`);
  }

  build() {
    this.subject(`${this.inviter} invited you to ${this.organisation} on Ledger`)
      .greeting("Hello,")
      .line(`${this.inviter} has invited you to join ${this.organisation} on Ledger as ${this.role == "viewer" ? "a" : "an"} ${this.role}.`)
      .action("Accept invitation", this.url)
      .line("This invitation will expire in 7 days.")
      .line("If you weren't expecting it, no further action is required.");
  }
}
