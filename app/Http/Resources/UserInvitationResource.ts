import { JsonResource } from "@hex-js/hex";
import type Invitation from "#app/Models/Invitation";
import type Organisation from "#app/Models/Organisation";
import type User from "#app/Models/User";

// An invitation to the signed-in user, as the page for someone in no organisation lists it (S9, S12): which
// organisation, in what role, from whom, and when it expires — never its token, which only its link carries.
export default class UserInvitationResource extends JsonResource<Invitation & { readonly organisation: Organisation | null; readonly inviter: User | null }> {
  override toArray() {
    const invitation = this.resource;

    return {
      id: invitation.id,
      organisation: invitation.organisation?.name ?? null,
      role: invitation.role,
      invited_by: invitation.inviter?.name ?? null,
      sent_at: day(invitation.sent_at),
      expires_at: day(invitation.expiresAt),
      expired: invitation.expired,
    };
  }
}

function day(date: Date) {
  return date.toISOString().slice(0, 10);
}
