import { Model } from "@hex-js/hex";
import Account from "#app/Models/Account";
import CreditNote from "#app/Models/CreditNote";
import TaxRate from "#app/Models/TaxRate";

// A line of a credit note (I1): the document's line it credits and how much of its quantity, with that line's description,
// account, price and tax rate as they were. Rewritten with its note, never alone.
export default class CreditNoteLine extends Model.table("credit_note_lines", { timestamps: false, casts: { quantity: "float" } }) {
  readonly relations = {
    creditNote: this.belongsTo(() => CreditNote, { foreignKey: "credit_note_id" }),
    account: this.belongsTo(() => Account),
    taxRate: this.belongsTo(() => TaxRate, { foreignKey: "tax_rate_id" }),
  };
}
