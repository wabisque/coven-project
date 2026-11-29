import type { Request } from "@hex-js/hex";
import { AuthenticationError, Gate, Mail, QueryError, ValidationError } from "@hex-js/hex";
import InviteRequest from "#app/Http/Requests/Members/InviteRequest";
import InvitationResource from "#app/Http/Resources/InvitationResource";
import InvitationMail from "#app/Mail/InvitationMail";
import Invitation from "#app/Models/Invitation";
import Membership from "#app/Models/Membership";
import User from "#app/Models/User";
import type CurrentOrganisation from "#app/Support/CurrentOrganisation";

// An organisation's invitations (S9; the stub's invite(), resendInvitation(), revokeInvitation()): who's been
// asked to join and as what, someone asked, an invitation sent again or taken back. Under
// `/organisations/{organisation}` (H26), for its owner and admins (H25); an invitation is named by its id, never
// its token, which only the mail has.
export default class InvitationController {
  static readonly requests = { store: InviteRequest };

  private readonly current: CurrentOrganisation;

  constructor(current: CurrentOrganisation) {
    this.current = current;
  }

  // Those waiting, by email — expired ones too, to resend or take back.
  async index() {
    await Gate.authorise("manageMembers", this.current.organisation);

    const invitations = await this.current.organisation.related("invitations").with("inviter").orderBy("email").get();

    return InvitationResource.collection(invitations);
  }

  // Asks an email to join, with a role: not someone who's in already, or asked already. 201.
  async store(request: InviteRequest) {
    const organisation = this.current.organisation;
    const email = request.validated("email");
    const member = await Membership.where("organisation_id", organisation.id)
      .whereIn("user_id", (await User.where("email", email).get()).pluck("id").all())
      .first();

    if(member)
      throw new ValidationError({ email: [`${(await User.findOrFail(member.user_id)).name} is already in ${organisation.name}.`] });

    const inviter = await signedIn(request);
    const issued = await Invitation.issue(organisation, inviter, email, request.validated("role") as Invitation["role"]).catch((error: unknown) => {
      throw error instanceof QueryError && error.code == "ER_DUP_ENTRY" ? invitedAlready() : error;
    });

    await Mail.to(email).queue(InvitationMail.for(issued.invitation, issued.token, inviter.name, organisation.name));

    return new InvitationResource(await issued.invitation.load("inviter")).status(201);
  }

  // Sends it again: a new link, the old one dead, for seven days more.
  async resend(request: Request) {
    await Gate.authorise("manageMembers", this.current.organisation);

    const invitation = await this.target(request);
    const token = await invitation.renew();
    const inviter = await signedIn(request);

    await Mail.to(invitation.email).queue(InvitationMail.for(invitation, token, inviter.name, this.current.organisation.name));

    return new InvitationResource(await invitation.load("inviter"));
  }

  // Takes it back: its link is dead. 204.
  async destroy(request: Request) {
    await Gate.authorise("manageMembers", this.current.organisation);
    await (await this.target(request)).delete();

    return null;
  }

  // The invitation the route's `{invitation}` names, in this organisation: not found if it's another's.
  private target(request: Request) {
    return this.current.organisation.related("invitations").where("id", Number(request.route("invitation"))).firstOrFail();
  }
}

function invitedAlready() {
  return new ValidationError({ email: ["This email has been invited already: resend that invitation instead."] });
}

async function signedIn(request: Request) {
  const user = await request.user();

  if(!user)
    throw new AuthenticationError();

  return user;
}
