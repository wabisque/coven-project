import { MailMessage, Notification } from "@hex-js/hex";

// Told to someone an admin or the owner has removed from an organisation (S10): by mail, and in Ledger's notifications, which are theirs
// wherever they work. What it says is fixed when it's sent.
export default class RemovedFromOrganisation extends Notification {
  readonly by: string;
  readonly organisation: string;

  constructor(by: string, organisation: string) {
    super();
    this.by = by;
    this.organisation = organisation;
  }

  via() {
    return ["mail", "database", "broadcast"];
  }

  private get message() {
    return `${this.by} removed you from ${this.organisation}.`;
  }

  toMail() {
    return new MailMessage()
      .subject(`You were removed from ${this.organisation}`)
      .greeting("Hello,")
      .line(this.message)
      .line("You can no longer see its books. If this is a mistake, ask them to invite you again.");
  }

  toDatabase() {
    return { message: this.message, by: this.by, organisation: this.organisation };
  }
}
