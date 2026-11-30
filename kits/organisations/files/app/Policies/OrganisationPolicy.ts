import { Policy } from "@coven-js/coven";
import Membership from "#app/Models/Membership";
import Organisation from "#app/Models/Organisation";
import Roles from "#app/Support/Roles";
import type User from "#app/Models/User";

// What a user may do to an organisation as a whole, by their role in it.
export default class OrganisationPolicy extends Policy.for(Organisation) {
  // See its members and invitations, invite, resend and revoke.
  async manageMembers(user: User, organisation: Organisation) {
    const membership = await Membership.of(user, organisation.id);

    return membership && Roles.can(membership.role, "manage-members")
      ? true
      : this.deny("Only the organisation's owner or an admin can do this.");
  }

  // See and change its settings: its name, currency, fiscal year and what heads its invoices.
  async manageOrganisation(user: User, organisation: Organisation) {
    const membership = await Membership.of(user, organisation.id);

    return membership && Roles.can(membership.role, "manage-organisation")
      ? true
      : this.deny("Only the organisation's owner or an admin can do this.");
  }
}
