import { DB, Model } from "@hex-js/hex";
import Organisation from "#app/Models/Organisation";
import User from "#app/Models/User";

// A user's place in an organisation, and their role in it (S5): the `organisation_user` table as a model of its
// own (H26), so a policy can be asked of it and the members' calls can name it.
export default class Membership extends Model.table("organisation_user") {
  readonly relations = {
    organisation: this.belongsTo(() => Organisation),
    user: this.belongsTo(() => User),
  };

  // The user's place in the organisation, or null when they've none.
  static of(user: User, organisationId: number) {
    return Membership.where("organisation_id", organisationId).where("user_id", user.id).first();
  }

  // Ends it (S10): the user is out of the organisation, and if it was the one they were working in (S12), they
  // work in the first of their others, or none. What they recorded stays.
  async end() {
    await DB.transaction(async () => {
      const user = await User.findOrFail(this.user_id);

      await this.delete();

      if(user.current_organisation_id == this.organisation_id) {
        const next = await Membership.where("user_id", user.id).orderBy("id").first();

        await user.update({ current_organisation_id: next?.organisation_id ?? null });
      }
    });
  }

  // Passes the organisation to this admin, and their owner becomes an admin (S10): both or neither.
  async receiveOwnership(from: Membership) {
    await DB.transaction(async () => {
      await from.update({ role: "admin" });
      await this.update({ role: "owner" });
    });
  }
}
