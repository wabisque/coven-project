import { Migration, Schema } from "@hex-js/hex";

// An entry's lines (T1): an account, a debit or a credit in the account's own currency's minor units, and the same in
// the organisation's base currency — worked out once, when the entry is recorded, at its rate (T4), so what's kept is
// what balanced and every figure is a plain sum. A line on a Receivables or Payables account names its contact (K4),
// and a charge on it the day it's due. `organisation_id` is kept on the line, so every sum names the organisation.
export default class extends Migration {
  async up() {
    await Schema.create("entry_lines", (table) => {
      table.id();
      table.foreignId("entry_id").constrained().cascadeOnDelete();
      table.foreignId("organisation_id").constrained().cascadeOnDelete();
      table.foreignId("account_id").constrained().restrictOnDelete();
      table.foreignId("contact_id").nullable().constrained().restrictOnDelete();
      table.date("due_date").nullable();
      table.string("memo").default("");
      table.unsignedBigInteger("debit").default(0);
      table.unsignedBigInteger("credit").default(0);
      table.unsignedBigInteger("base_debit").default(0);
      table.unsignedBigInteger("base_credit").default(0);
      table.index(["organisation_id", "account_id"]);
    });
  }

  async down() {
    await Schema.dropIfExists("entry_lines");
  }
}
