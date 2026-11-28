import { Model } from "@hex-js/hex";
import Contact from "#app/Models/Contact";
import DocumentLine from "#app/Models/DocumentLine";
import Entry from "#app/Models/Entry";
import Organisation from "#app/Models/Organisation";
import User from "#app/Models/User";

// An invoice to a customer, or a bill from a supplier (I1–I10). What it adds up to and what's still owed on it are worked
// out (Documents), not kept: the figures from its lines, what's owed from what the contact's payments have settled.
export default class Document extends Model.table("documents", {
  casts: { prices_include_tax: "boolean", issued_at: "datetime", changed_at: "datetime", voided_at: "datetime", sent_at: "datetime" },
}) {
  readonly relations = {
    organisation: this.belongsTo(() => Organisation),
    contact: this.belongsTo(() => Contact),
    entry: this.belongsTo(() => Entry),
    lines: this.hasMany(() => DocumentLine),
    creator: this.belongsTo(() => User, { foreignKey: "created_by" }),
    issuer: this.belongsTo(() => User, { foreignKey: "issued_by" }),
    changer: this.belongsTo(() => User, { foreignKey: "changed_by" }),
    voider: this.belongsTo(() => User, { foreignKey: "voided_by" }),
    sender: this.belongsTo(() => User, { foreignKey: "sent_by" }),
  };

  // Whether it's a draft: not in the books, and not voided either.
  get isDraft(): boolean {
    return this.entry_id === null && this.voided_at === null;
  }
}
