// Someone has accepted an invitation to an organisation (S9): by its link or from the page for someone in none, or by registering with it.
// What it carries is ids and the role — plain values, since a queued listener is given it as JSON (H31). `inviter` is null when whoever
// sent it has since left. Dispatched once the invitation's been used and the user is in.
export default class InvitationAccepted {
  readonly organisation: number;
  readonly inviter: number | null;
  readonly user: number;
  readonly role: string;

  constructor(organisation: number, inviter: number | null, user: number, role: string) {
    this.organisation = organisation;
    this.inviter = inviter;
    this.user = user;
    this.role = role;
  }
}
