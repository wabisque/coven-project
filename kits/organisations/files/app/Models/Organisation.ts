import { Model } from "@coven-js/coven";
import Invitation from "#app/Models/Invitation";
import Membership from "#app/Models/Membership";
import User from "#app/Models/User";

// An organisation — a workspace, a team, a school — and its members, each with a role in it. What belongs to an organisation is found through it (`organisation.related("posts")`), so each
// query names its organisation; add those relations here.
export default class Organisation extends Model.table("organisations") {
  readonly relations = {
    memberships: this.hasMany(() => Membership),
    invitations: this.hasMany(() => Invitation),
    members: this.belongsToMany(() => User, { table: "organisation_user", pivot: ["role"], timestamps: true }),
  };
}
