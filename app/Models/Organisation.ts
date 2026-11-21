import { Model } from "@hex-js/hex";
import User from "#app/Models/User";

// An organisation whose books Ledger keeps (S6, S14), and its members, each with a role (S5).
export default class Organisation extends Model.table("organisations") {
  readonly relations = {
    members: this.belongsToMany(() => User, { table: "organisation_user", pivot: ["role"], timestamps: true }),
  };
}
