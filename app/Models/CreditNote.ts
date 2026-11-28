import { Model } from "@hex-js/hex";
import Contact from "#app/Models/Contact";
import CreditNoteLine from "#app/Models/CreditNoteLine";
import Document from "#app/Models/Document";
import Entry from "#app/Models/Entry";
import Organisation from "#app/Models/Organisation";
import User from "#app/Models/User";

// A credit note (I1): some or all of an invoice's — or a bill's — lines' quantities at their prices and tax. What it adds up
// to is worked out from its lines (DocumentFigures), as the document's is.
export default class CreditNote extends Model.table("credit_notes", {
  casts: { prices_include_tax: "boolean", issued_at: "datetime", voided_at: "datetime" },
}) {
  readonly relations = {
    organisation: this.belongsTo(() => Organisation),
    document: this.belongsTo(() => Document),
    contact: this.belongsTo(() => Contact),
    entry: this.belongsTo(() => Entry),
    lines: this.hasMany(() => CreditNoteLine),
    issuer: this.belongsTo(() => User, { foreignKey: "issued_by" }),
    voider: this.belongsTo(() => User, { foreignKey: "voided_by" }),
  };
}
