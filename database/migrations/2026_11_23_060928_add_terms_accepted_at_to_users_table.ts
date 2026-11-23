import { Migration, Schema } from "@hex-js/hex";

// When each user agreed to the Terms of Service and the Privacy Policy, as they registered (A7): Ledger is to be
// sold, so the consent is on record.
export default class extends Migration {
  async up() {
    await Schema.table("users", (table) => {
      table.timestamp("terms_accepted_at").nullable().after("password");
    });
  }

  async down() {
    await Schema.table("users", (table) => {
      table.dropColumn("terms_accepted_at");
    });
  }
}
