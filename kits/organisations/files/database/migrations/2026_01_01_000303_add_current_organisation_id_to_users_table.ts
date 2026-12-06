import { Migration, Schema } from "@coven-js/coven";

// The organisation each user is working in, if they're in any (the one they last chose).
export default class extends Migration {
  async up() {
    await Schema.table("users", (table) => {
      table.foreignId("current_organisation_id").nullable().constrained("organisations").nullOnDelete();
    });
  }

  async down() {
    await Schema.table("users", (table) => {
      table.dropConstrainedForeignId("current_organisation_id");
    });
  }
}
