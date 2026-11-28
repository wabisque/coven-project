import { Migration, Schema } from "@hex-js/hex";

// The lines of an invoice or bill (I2): what it's for, its account, how many at what price (in minor units), and its tax
// rate. A line's amount is its quantity times its price, before tax or including it as the document says; `position` is its
// place on the document, which a credit note's lines name (I1).
export default class extends Migration {
  async up() {
    await Schema.create("document_lines", (table) => {
      table.id();
      table.foreignId("document_id").constrained().cascadeOnDelete();
      table.unsignedSmallInteger("position");
      table.string("description");
      table.foreignId("account_id").constrained("accounts").restrictOnDelete();
      table.decimal("quantity", 12, 3);
      table.unsignedBigInteger("price");
      table.foreignId("tax_rate_id").constrained("tax_rates").restrictOnDelete();
      table.unique(["document_id", "position"]);
    });
  }

  async down() {
    await Schema.dropIfExists("document_lines");
  }
}
