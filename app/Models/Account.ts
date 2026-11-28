import { Model } from "@hex-js/hex";
import DocumentLine from "#app/Models/DocumentLine";
import EntryLine from "#app/Models/EntryLine";
import Organisation from "#app/Models/Organisation";

// An account in an organisation's chart (G1–G10): what its entries are recorded against; its balances are worked out from
// them (Balances).
export default class Account extends Model.table("accounts", {
  casts: { system: "boolean", archived: "boolean" },
}) {
  readonly relations = {
    organisation: this.belongsTo(() => Organisation),
  };

  // What Balances worked out for it, when they were asked of a whole chart at once.
  standing: { balance: number; base_balance: number; has_entries: boolean } | null = null;

  // Whether any entry names it (G4, G5): which fixes its type, sub-type and currency, and means it can only be
  // archived, not deleted.
  async hasEntries(): Promise<boolean> {
    return this.standing?.has_entries ?? (await EntryLine.where("account_id", this.id).exists() || await DocumentLine.where("account_id", this.id).exists());
  }
}
