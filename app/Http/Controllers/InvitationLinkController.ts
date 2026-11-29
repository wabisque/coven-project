import type { Request } from "@hex-js/hex";
import { AuthenticationError, Event, HttpError, Response } from "@hex-js/hex";
import InvitationAccepted from "#app/Events/InvitationAccepted";
import InvitationDetailsResource from "#app/Http/Resources/InvitationDetailsResource";
import UserResource from "#app/Http/Resources/UserResource";
import Invitation from "#app/Models/Invitation";
import type User from "#app/Models/User";

// An invitation by its link's token (S9; the stub's invitation(), acceptInvitation(), declineInvitation()): what
// it is, for anyone who has the link; and, for the user it's for — signed in, with its email — joining or turning
// it down. The token is 32 random bytes, so a wrong one is a 404 whoever asks (H26).
export default class InvitationLinkController {
  // Whose it is, where to and from whom, expired or not: the page says which, and whom to ask.
  async show(request: Request) {
    const invitation = await found(request);

    return new InvitationDetailsResource(await (await invitation.load("organisation")).load("inviter"));
  }

  // Joins its organisation with its role, which becomes the one they work in (S12); the invitation is used. The
  // user as the API has them.
  async accept(request: Request) {
    const user = await signedIn(request);
    const invitation = await forThem(request, user);

    if(invitation.expired)
      throw new HttpError(410, "This invitation has expired.");

    // Used once, even asked twice at the same time: only the one that deleted it joins.
    if(!await invitation.redeem(user))
      throw notValid();

    await Event.dispatch(new InvitationAccepted(invitation.organisation_id, invitation.invited_by, user.id, invitation.role));

    return new UserResource(await (await user.refresh()).withOrganisations());
  }

  // Turns it down: gone, and no one joins. 204.
  async decline(request: Request) {
    await (await forThem(request, await signedIn(request))).delete();

    return Response.noContent();
  }
}

// The invitation the route's token is of.
async function found(request: Request) {
  const invitation = await Invitation.byToken(request.route("token") ?? "");

  if(!invitation)
    throw notValid();

  return invitation;
}

// The invitation, if it's for the user: another's isn't theirs to take or leave.
async function forThem(request: Request, user: User) {
  const invitation = await found(request);

  if(!invitation.isFor(user.email))
    throw new HttpError(403, `This invitation is for ${invitation.email}.`);

  return invitation;
}

function notValid() {
  return new HttpError(404, "This invitation isn't valid: it may have been revoked or used.");
}

async function signedIn(request: Request) {
  const user = await request.user();

  if(!user)
    throw new AuthenticationError();

  return user;
}
