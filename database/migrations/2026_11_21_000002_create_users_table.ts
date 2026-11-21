import { Migration, Schema } from "@hex-js/hex";

// Users: who they are, when their email was confirmed and a new one waiting to be (S3), their password's hash,
// and the organisation they're working in (S12).
export default class extends Migration {
  async up() {
    await Schema.create("users", (table) => {
      table.id();
      table.string("name");
      table.string("email").unique();
      table.timestamp("email_verified_at").nullable();
      table.string("pending_email").nullable();
      table.string("password");
      table.foreignId("current_organisation_id").nullable().constrained("organisations").nullOnDelete();
      table.timestamps();
    });
  }

  async down() {
    await Schema.dropIfExists("users");
  }
}
