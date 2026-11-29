import type { Request } from "@hex-js/hex";
import { Event, HttpError, Response } from "@hex-js/hex";
import InvitationAccepted from "#app/Events/InvitationAccepted";
import InvitationDetailsResource from "#app/Http/Resources/InvitationDetailsResource";
import UserResource from "#app/Http/Resources/UserResource";
import { invitationFound, linkInvalid, linkInvitationFor, signedIn } from "#app/Http/internal";

// An invitation by its link's token (S9; the stub's invitation(), acceptInvitation(), declineInvitation()): what
// it is, for anyone who has the link; and, for the user it's for — signed in, with its email — joining or turning
// it down. The token is 32 random bytes, so a wrong one is a 404 whoever asks (H26).
export default class InvitationLinkController {
  // Whose it is, where to and from whom, expired or not: the page says which, and whom to ask.
  async show(request: Request) {
    const invitation = await invitationFound(request);

    return new InvitationDetailsResource(await (await invitation.load("organisation")).load("inviter"));
  }

  // Joins its organisation with its role, which becomes the one they work in (S12); the invitation is used. The
  // user as the API has them.
  async accept(request: Request) {
    const user = await signedIn(request);
    const invitation = await linkInvitationFor(request, user);

    if(invitation.expired)
      throw new HttpError(410, "This invitation has expired.");

    // Used once, even asked twice at the same time: only the one that deleted it joins.
    if(!await invitation.redeem(user))
      throw linkInvalid();

    await Event.dispatch(new InvitationAccepted(invitation.organisation_id, invitation.invited_by, user.id, invitation.role));

    return new UserResource(await (await user.refresh()).withOrganisations());
  }

  // Turns it down: gone, and no one joins. 204.
  async decline(request: Request) {
    await (await linkInvitationFor(request, await signedIn(request))).delete();

    return Response.noContent();
  }
}

