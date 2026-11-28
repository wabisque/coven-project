import { Model } from "@hex-js/hex";
import Organisation from "#app/Models/Organisation";

// A customer or supplier of an organisation (K1). What they owe and are owed comes from the lines that name them (K4),
// which the journal will keep; until it does, none do.
export default class Contact extends Model.table("contacts", {
  casts: { archived: "boolean" },
}) {
  readonly relations = {
    organisation: this.belongsTo(() => Organisation),
  };

  // Whether any line names them (K3): which means they can only be archived.
  async hasLines(): Promise<boolean> {
    return false;
  }

  // The sides of the books their lines are on: "Receivables" and "Payables" (K1). A customer who has lines on
  // Payables can't become only a customer, and so on.
  async sides(): Promise<ReadonlySet<"Receivables" | "Payables">> {
    return new Set();
  }

  // What they owe the organisation on its Receivables accounts, and what it owes them on its Payables, in the base
  // currency's minor units (K1).
  async owes(): Promise<number> {
    return 0;
  }

  async owed(): Promise<number> {
    return 0;
  }
}
