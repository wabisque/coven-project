import { Model } from "@hex-js/hex";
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
}
