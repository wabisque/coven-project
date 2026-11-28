import { Migration, Schema } from "@hex-js/hex";

// An organisation's customers and suppliers (K1): a name of its own, whether they're a customer, a supplier or both,
// how to reach them, their address and TIN (for the invoices made out to them, I9), the days they're given to pay
// (K4) and notes. An archived contact is hidden from pickers and the list, their lines staying (K3).
export default class extends Migration {
  async up() {
    await Schema.create("contacts", (table) => {
      table.id();
      table.foreignId("organisation_id").constrained().cascadeOnDelete();
      table.string("name");
      table.enum("kind", ["customer", "supplier", "both"]);
      table.string("email").default("");
      table.string("phone", 50).default("");
      table.string("address", 500).default("");
      table.string("tin", 50).default("");
      table.unsignedSmallInteger("terms").default(0);
      table.text("notes");
      table.boolean("archived").default(false);
      table.timestamps();
      table.unique(["organisation_id", "name"]);
    });
  }

  async down() {
    await Schema.dropIfExists("contacts");
  }
}
