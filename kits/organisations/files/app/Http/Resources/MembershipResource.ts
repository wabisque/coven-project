import { JsonResource } from "@coven-js/coven";
import type Organisation from "#app/Models/Organisation";

// An organisation someone belongs to, as their resource lists it: which, and their role in it, from the membership.
export default class MembershipResource extends JsonResource<Organisation & { readonly pivot: { readonly role: string } }> {
  override toArray() {
    const organisation = this.resource;

    return {
      id: organisation.id,
      name: organisation.name,
      role: organisation.pivot.role,
    };
  }
}
