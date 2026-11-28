import { JsonResource } from "@hex-js/hex";
import type Invitation from "#app/Models/Invitation";
import type User from "#app/Models/User";

// An invitation waiting, as the organisation's admins see it (S9): its email, its role, who sent it and the days
// it was sent and expires on. Never its token (H26): that went in the mail. Needs `inviter` loaded.
export default class InvitationResource extends JsonResource<Invitation & { readonly inviter: User | null }> {
  override toArray() {
    const invitation = this.resource;

    return {
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      invited_by: invitation.inviter?.name ?? null,
      sent_at: day(invitation.sent_at),
      expires_at: day(invitation.expiresAt),
    };
  }
}

function day(date: Date) {
  return date.toISOString().slice(0, 10);
}
