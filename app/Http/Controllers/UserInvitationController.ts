import type { Request } from "@hex-js/hex";
import { Event, HttpError, Response } from "@hex-js/hex";
import InvitationAccepted from "#app/Events/InvitationAccepted";
import UserInvitationResource from "#app/Http/Resources/UserInvitationResource";
import UserResource from "#app/Http/Resources/UserResource";
import Invitation from "#app/Models/Invitation";
import { signedIn, userInvitationFor, userInvitationNotFound } from "#app/Http/internal";

// The invitations to the signed-in user's own email (S9, S12): what the page for someone in no organisation lists,
// to accept or turn down by id — the link's token is only in the email, kept as its hash, so it isn't what names
// one here. They're theirs by their email alone, so one for anyone else is a 404, as one that isn't there. Expired
// ones are listed, saying so; accepting one is 410, as through its link.
export default class UserInvitationController {
  async index(request: Request) {
    const user = await signedIn(request);
    const invitations = await Invitation.where("email", user.email).with("organisation", "inviter").orderBy("sent_at", "desc").get();

    return UserInvitationResource.collection(invitations);
  }

  async accept(request: Request) {
    const user = await signedIn(request);
    const invitation = await userInvitationFor(request, user);

    if(invitation.expired)
      throw new HttpError(410, "This invitation has expired.");

    if(!await invitation.redeem(user))
      throw userInvitationNotFound();

    await Event.dispatch(new InvitationAccepted(invitation.organisation_id, invitation.invited_by, user.id, invitation.role));

    return new UserResource(await (await user.refresh()).withOrganisations());
  }

  async decline(request: Request) {
    await (await userInvitationFor(request, await signedIn(request))).delete();

    return Response.noContent();
  }
}

