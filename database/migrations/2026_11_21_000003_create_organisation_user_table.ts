import { Migration, Schema } from "@hex-js/hex";

// Who belongs to which organization, and as what (S5).
export default class extends Migration {
  async up() {
    await Schema.create("organisation_user", (table) => {
      table.foreignId("organisation_id").constrained().cascadeOnDelete();
      table.foreignId("user_id").constrained().cascadeOnDelete();
      table.enum("role", ["owner", "admin", "accountant", "viewer"]);
      table.timestamps();
      table.primary(["organisation_id", "user_id"]);
    });
  }

  async down() {
    await Schema.dropIfExists("organisation_user");
  }
}
