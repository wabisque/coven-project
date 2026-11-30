import type { EventData } from "@coven-js/coven";
import { Notifications, QueuedListener } from "@coven-js/coven";
import type InvitationAccepted from "#app/Events/InvitationAccepted";
import InviteeJoined from "#app/Notifications/InviteeJoined";
import Organisation from "#app/Models/Organisation";
import User from "#app/Models/User";

// Tells whoever sent an invitation that it was accepted: a queued listener, so the person accepting isn't kept waiting for it. It's
// given the event's ids, and finds the rest; if the inviter has since left, or the organisation's gone, there's no one to tell.
export default class NotifyInviter extends QueuedListener<InvitationAccepted> {
  async handleEvent({ organisation, inviter, user, role }: EventData<InvitationAccepted>) {
    if(inviter === null)
      return;

    const [who, joined, where] = await Promise.all([User.where("id", inviter).first(), User.where("id", user).first(), Organisation.where("id", organisation).first()]);

    if(who && joined && where)
      await Notifications.send(who, new InviteeJoined(joined.name, where.name, role));
  }
}
