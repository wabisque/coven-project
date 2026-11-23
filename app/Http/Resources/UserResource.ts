import { JsonResource } from "@hex-js/hex";
import type User from "#app/Models/User";

// The signed-in user, as the API answers with them (H23) — what Ledger's session holds: who they are, whether
// their email is confirmed and a new one waiting (S3), the organisation they're working in (S12), and each of
// theirs, by name, with their role in it (S5).
export default class UserResource extends JsonResource<User> {
  override async toArray() {
    const user = await this.resource.load({ organisations: (query) => query.orderBy("name") });

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      verified: user.verified,
      pending_email: user.pending_email ?? null,
      current_organisation_id: user.current_organisation_id,
      organisations: user.organisations.map((organisation) => ({
        id: organisation.id,
        name: organisation.name,
        currency: organisation.currency,
        role: organisation.pivot.role,
      })),
    };
  }
}
