import { Model } from "@hex-js/hex";
import Account from "#app/Models/Account";
import Document from "#app/Models/Document";
import TaxRate from "#app/Models/TaxRate";

// A line of an invoice or bill (I2): what it's for, its account, a quantity (to three places) at a price in minor units,
// and its tax rate. Nothing here has timestamps: a line is rewritten with its document.
export default class DocumentLine extends Model.table("document_lines", { timestamps: false, casts: { quantity: "float" } }) {
  readonly relations = {
    document: this.belongsTo(() => Document),
    account: this.belongsTo(() => Account),
    taxRate: this.belongsTo(() => TaxRate, { foreignKey: "tax_rate_id" }),
  };
}
