import { JsonResource } from "@hex-js/hex";
import type Invitation from "#app/Models/Invitation";
import type Organisation from "#app/Models/Organisation";
import type User from "#app/Models/User";

// An invitation as its link's page shows it (S9), to anyone with the link: whose it is, where to, as what, from
// whom, and whether it's expired — which the page says, with whom to ask. Needs `organisation` and `inviter`
// loaded.
export default class InvitationDetailsResource extends JsonResource<Invitation & { readonly organisation: Organisation | null; readonly inviter: User | null }> {
  override toArray() {
    const invitation = this.resource;

    return {
      email: invitation.email,
      role: invitation.role,
      organisation: invitation.organisation?.name ?? null,
      invited_by: invitation.inviter?.name ?? null,
      expired: invitation.expired,
    };
  }
}
