import { Model } from "@hex-js/hex";
import Account from "#app/Models/Account";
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
  // be archived. None can yet — the documents come after — and this is where they say so.
  async usedOn(): Promise<number> {
    return 0;
  }
}
