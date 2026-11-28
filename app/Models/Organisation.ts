import { Model } from "@hex-js/hex";
import Account from "#app/Models/Account";
import Contact from "#app/Models/Contact";
import CreditNote from "#app/Models/CreditNote";
import Document from "#app/Models/Document";
import Entry from "#app/Models/Entry";
import TaxRate from "#app/Models/TaxRate";
import Invitation from "#app/Models/Invitation";
import Membership from "#app/Models/Membership";
import User from "#app/Models/User";

// An organisation whose books Ledger keeps (S6, S14), and its members, each with a role (S5).
export default class Organisation extends Model.table("organisations", { casts: { chart_reviewed_at: "datetime" } }) {
  readonly relations = {
    accounts: this.hasMany(() => Account),
    contacts: this.hasMany(() => Contact),
    creditNotes: this.hasMany(() => CreditNote),
    documents: this.hasMany(() => Document),
    entries: this.hasMany(() => Entry),
    taxRates: this.hasMany(() => TaxRate),
    memberships: this.hasMany(() => Membership),
    invitations: this.hasMany(() => Invitation),
    members: this.belongsToMany(() => User, { table: "organisation_user", pivot: ["role"], timestamps: true }),
  };

  // Whether anything's been recorded in its books (D5), which fixes its base currency: any entry, the opening
  // balances' too.
  async hasTransactions(): Promise<boolean> {
    return this.related("entries").exists();
  }
}
