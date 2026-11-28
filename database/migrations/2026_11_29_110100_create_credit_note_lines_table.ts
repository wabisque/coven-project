import { Migration, Schema } from "@hex-js/hex";

// The lines of a credit note (I1): the document's line it credits (`line`, its place on the document) and how much of its
// quantity; its description, account, price and tax rate are that line's, kept as they were.
export default class extends Migration {
  async up() {
    await Schema.create("credit_note_lines", (table) => {
      table.id();
      table.foreignId("credit_note_id").constrained().cascadeOnDelete();
      table.unsignedSmallInteger("position");
      table.unsignedSmallInteger("line");
      table.string("description");
      table.foreignId("account_id").constrained("accounts").restrictOnDelete();
      table.decimal("quantity", 12, 3);
      table.unsignedBigInteger("price");
      table.foreignId("tax_rate_id").constrained("tax_rates").restrictOnDelete();
      table.unique(["credit_note_id", "position"]);
    });
  }

  async down() {
    await Schema.dropIfExists("credit_note_lines");
  }
}
