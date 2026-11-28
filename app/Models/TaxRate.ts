import { Model } from "@hex-js/hex";
import Account from "#app/Models/Account";
import DocumentLine from "#app/Models/DocumentLine";
import Organisation from "#app/Models/Organisation";

// A tax rate in an organisation (I3). `rate` is in hundredths of a percent.
export default class TaxRate extends Model.table("tax_rates", {
  casts: { is_default: "boolean", archived: "boolean" },
}) {
  readonly relations = {
    organisation: this.belongsTo(() => Organisation),
    account: this.belongsTo(() => Account),
  };

  // How many invoice and bill lines (drafts too) use it (I3): once one does, its percentage is fixed and it can only
  // be archived.
  async usedOn(): Promise<number> {
    return DocumentLine.where("tax_rate_id", this.id).count();
  }
}
