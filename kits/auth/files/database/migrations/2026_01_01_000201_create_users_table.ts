import { Migration, Schema } from "@coven-js/coven";

// Users: who they are, when their email was confirmed and a new one waiting to be, and their password's hash.
export default class extends Migration {
  async up() {
    await Schema.create("users", (table) => {
      table.id();
      table.string("name");
      table.string("email").unique();
      table.timestamp("email_verified_at").nullable();
      table.string("pending_email").nullable();
      table.string("password");
      table.timestamps();
    });
  }

  async down() {
    await Schema.dropIfExists("users");
  }
}
