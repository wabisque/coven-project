import { Migration, Schema } from "@hex-js/hex";

// Organizations (S6, S14): their name, base currency (D5), the month their fiscal year starts in (D2), and what
// heads their invoices and credit notes (I9), each of which may be empty.
export default class extends Migration {
  async up() {
    await Schema.create("organisations", (table) => {
      table.id();
      table.string("name");
      table.char("currency", 3);
      table.unsignedTinyInteger("fiscal_year_start").default(1);
      table.string("address", 500).default("");
      table.string("phone", 50).default("");
      table.string("email").default("");
      table.string("tin", 50).default("");
      table.string("vat_number", 50).default("");
      table.timestamps();
    });
  }

  async down() {
    await Schema.dropIfExists("organisations");
  }
}
