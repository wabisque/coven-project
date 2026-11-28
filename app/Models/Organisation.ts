import { Model } from "@hex-js/hex";
import Account from "#app/Models/Account";
import Invitation from "#app/Models/Invitation";
import Membership from "#app/Models/Membership";
import User from "#app/Models/User";

// An organisation whose books Ledger keeps (S6, S14), and its members, each with a role (S5).
export default class Organisation extends Model.table("organisations", { casts: { chart_reviewed_at: "datetime" } }) {
  readonly relations = {
    accounts: this.hasMany(() => Account),
    memberships: this.hasMany(() => Membership),
    invitations: this.hasMany(() => Invitation),
    members: this.belongsToMany(() => User, { table: "organisation_user", pivot: ["role"], timestamps: true }),
  };

  // Whether anything's been recorded in its books (D5), which fixes its base currency. Nothing can be yet: the books
  // arrive in Ledger's API after the settings, and this is where they say so.
  async hasTransactions(): Promise<boolean> {
    return false;
  }
}
