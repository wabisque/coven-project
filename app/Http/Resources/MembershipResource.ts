import { JsonResource } from "@hex-js/hex";
import type Organisation from "#app/Models/Organisation";

// An organisation someone belongs to, as their resource lists it (S5): which, its base currency (D5), and their
// role in it, from the membership.
export default class MembershipResource extends JsonResource<Organisation & { readonly pivot: { readonly role: string } }> {
  override toArray() {
    const organisation = this.resource;

    return {
      id: organisation.id,
      name: organisation.name,
      currency: organisation.currency,
      role: organisation.pivot.role,
    };
  }
}
