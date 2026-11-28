import { Policy } from "@hex-js/hex";
import Membership from "#app/Models/Membership";
import Organisation from "#app/Models/Organisation";
import Roles from "#app/Support/Roles";
import type User from "#app/Models/User";

// What a user may do to someone's place in an organisation (S10, H25), in the stub's words.
export default class MembershipPolicy extends Policy.for(Membership) {
  // Change their role.
  update(user: User, target: Membership) {
    return this.manageable(user, target);
  }

  // Take them out, on the same terms.
  delete(user: User, target: Membership) {
    return this.manageable(user, target);
  }

  // Give them the organisation (the owner's, to an admin): the owner then becomes an admin.
  async transfer(user: User, target: Membership) {
    const yours = await Membership.of(user, target.organisation_id);

    if(!yours || !Roles.can(yours.role, "transfer-ownership"))
      return this.deny("Only the organisation's owner can do this.");

    return target.role == "admin" ? true : this.deny("Ownership can only go to an admin.");
  }

  // Leave: their own place, not the owner's, and not their only organisation.
  async leave(user: User, own: Membership) {
    if(own.user_id != user.id)
      return this.deny("You're not a member of that organisation.");

    const { name } = await Organisation.findOrFail(own.organisation_id);

    if(own.role == "owner")
      return this.deny(`You own ${name}: transfer ownership to an admin before you leave.`);

    return await Membership.where("user_id", user.id).count() > 1
      ? true
      : this.deny(`${name} is your only organisation, so you can't leave it.`);
  }

  // Someone the user may change or remove: by an owner or an admin, never the owner, nor themselves, and an
  // admin never another admin.
  private async manageable(user: User, target: Membership) {
    const yours = await Membership.of(user, target.organisation_id);

    if(!yours || !Roles.can(yours.role, "manage-members"))
      return this.deny("Only the organisation's owner or an admin can do this.");

    if(target.role == "owner")
      return this.deny("The owner's role can't change: they'd transfer ownership.");

    if(target.user_id == user.id)
      return this.deny("You can't change your own role.");

    return yours.role == "admin" && target.role == "admin"
      ? this.deny("Only the owner can change or remove an admin.")
      : true;
  }
}
