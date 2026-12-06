import type { EventData } from "@coven-js/coven";
import { Notifications, QueuedListener } from "@coven-js/coven";
import type MemberRemoved from "#app/Events/MemberRemoved";
import RemovedFromOrganisation from "#app/Notifications/RemovedFromOrganisation";
import Organisation from "#app/Models/Organisation";
import User from "#app/Models/User";

// Tells someone an admin or the owner removed from an organisation: a queued listener, given the event's ids, which finds the rest.
export default class NotifyRemovedMember extends QueuedListener<MemberRemoved> {
  async handleEvent({ organisation, user, by }: EventData<MemberRemoved>) {
    const [removed, remover, where] = await Promise.all([User.where("id", user).first(), User.where("id", by).first(), Organisation.where("id", organisation).first()]);

    if(removed && where)
      await Notifications.send(removed, new RemovedFromOrganisation(remover?.name ?? "An administrator", where.name));
  }
}
