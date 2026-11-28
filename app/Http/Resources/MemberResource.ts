import type { Request } from "@hex-js/hex";
import { JsonResource } from "@hex-js/hex";
import type Membership from "#app/Models/Membership";
import type User from "#app/Models/User";

// Someone in an organisation, as its members' list has them (S5, S10): their user's id — what `/members/{user}`
// names — their name and email, their role, and whether they're the signed-in user. Needs the membership's
// `user` loaded.
export default class MemberResource extends JsonResource<Membership & { readonly user: User | null }> {
  override async toArray(request: Request) {
    const membership = this.resource;
    const user = membership.user;

    return {
      id: membership.user_id,
      name: user?.name ?? null,
      email: user?.email ?? null,
      role: membership.role,
      you: membership.user_id == (await request.user())?.id,
    };
  }
}
