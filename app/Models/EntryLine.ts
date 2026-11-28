import { Model } from "@hex-js/hex";
import Account from "#app/Models/Account";
import Contact from "#app/Models/Contact";
import Entry from "#app/Models/Entry";

// A line of a journal entry (T1): an account, and a debit or a credit — in the account's own currency's minor units and,
// worked out when the entry was recorded, in the organisation's base currency's (T4). Nothing here has timestamps: a
// line is rewritten with its entry.
export default class EntryLine extends Model.table("entry_lines", { timestamps: false }) {
  readonly relations = {
    entry: this.belongsTo(() => Entry),
    account: this.belongsTo(() => Account),
    contact: this.belongsTo(() => Contact),
  };
}
