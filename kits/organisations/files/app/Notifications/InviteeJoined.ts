import { config, MailMessage, Notification } from "@coven-js/coven";

// Told to whoever sent an invitation when it's accepted: by mail and in the app's notifications. What it says is fixed when it's sent.
export default class InviteeJoined extends Notification {
  readonly name: string;
  readonly organisation: string;
  readonly role: string;

  constructor(name: string, organisation: string, role: string) {
    super();
    this.name = name;
    this.organisation = organisation;
    this.role = role;
  }

  via() {
    // {{#if realtime}}
    return ["mail", "database", "broadcast"];
    // {{/if}}
    // {{#unless realtime}}
    return ["mail", "database"];
    // {{/unless}}
  }

  private get message() {
    return `${this.name} accepted your invitation and joined ${this.organisation} as ${this.role == "admin" ? "an" : "a"} ${this.role}.`;
  }

  toMail() {
    return new MailMessage()
      .subject(`${this.name} joined ${this.organisation}`)
      .greeting("Hello,")
      .line(this.message)
      .action("See the members", `${config("app.frontendUrl")}/settings/members`);
  }

  toDatabase() {
    return { message: this.message, user: this.name, organisation: this.organisation, role: this.role };
  }
}
