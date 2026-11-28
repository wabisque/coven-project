import { Model } from "@hex-js/hex";
import Organisation from "#app/Models/Organisation";

// An account in an organisation's chart (G1–G10): what its entries are recorded against. Its balances come from the
// entries (T), which Ledger's API doesn't keep yet: until it does, no account has entries and every balance is nothing.
export default class Account extends Model.table("accounts", {
  casts: { system: "boolean", archived: "boolean" },
}) {
  readonly relations = {
    organisation: this.belongsTo(() => Organisation),
  };

  // Whether any entry names it (G4, G5): which fixes its type, sub-type and currency, and means it can only be
  // archived, not deleted. Nothing can yet — the journal arrives after the chart — and this is where it says so.
  async hasEntries(): Promise<boolean> {
    return false;
  }
}
