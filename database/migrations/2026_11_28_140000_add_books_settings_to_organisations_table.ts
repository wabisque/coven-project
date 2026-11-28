import { Migration, Schema } from "@hex-js/hex";

// How an organisation numbers what it records, and the day its books are closed to (S7, S8, I8): the prefix and the next
// number of its journal references, its invoices and its credit notes. A next number that isn't set is the highest used
// plus one, so it follows what's recorded; one that is set holds until the number passes it. `lock_date` closes the books
// up to and including a day: nothing dated on or before it is recorded, changed or removed.
export default class extends Migration {
  async up() {
    await Schema.table("organisations", (table) => {
      table.string("reference_prefix", 8).default("JE-");
      table.unsignedInteger("next_reference").nullable();
      table.string("invoice_prefix", 8).default("INV-");
      table.unsignedInteger("next_invoice").nullable();
      table.string("credit_note_prefix", 8).default("CN-");
      table.unsignedInteger("next_credit_note").nullable();
      table.date("lock_date").nullable();
    });
  }

  async down() {
    await Schema.table("organisations", (table) => {
      table.dropColumn("reference_prefix");
      table.dropColumn("next_reference");
      table.dropColumn("invoice_prefix");
      table.dropColumn("next_invoice");
      table.dropColumn("credit_note_prefix");
      table.dropColumn("next_credit_note");
      table.dropColumn("lock_date");
    });
  }
}
