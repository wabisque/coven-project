import type { ListenMap } from "@coven-js/coven";
import { EventServiceProvider } from "@coven-js/coven";
import InvitationAccepted from "#app/Events/InvitationAccepted";
import MemberRemoved from "#app/Events/MemberRemoved";
import NotifyInviter from "#app/Listeners/NotifyInviter";
import NotifyRemovedMember from "#app/Listeners/NotifyRemovedMember";

// What the app does when things happen in it, as Laravel's App\Providers\EventServiceProvider: each event, and its listeners in the
// order they're called. Both are queued listeners (app/Listeners), kept as jobs for a worker.
export default class AppEventServiceProvider extends EventServiceProvider {
  override listen(): ListenMap {
    return [
      [InvitationAccepted, [NotifyInviter]],
      [MemberRemoved, [NotifyRemovedMember]],
    ];
  }
}
