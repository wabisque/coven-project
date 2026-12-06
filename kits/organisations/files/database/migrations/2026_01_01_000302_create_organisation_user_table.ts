import { Migration, Schema } from "@coven-js/coven";

// Who belongs to which organisation, and as what: a membership of its own id, which a policy and a route name it by; its organisation and user are unique together.
export default class extends Migration {
  async up() {
    await Schema.create("organisation_user", (table) => {
      table.id();
      table.foreignId("organisation_id").constrained().cascadeOnDelete();
      table.foreignId("user_id").constrained().cascadeOnDelete();
      table.enum("role", ["owner", "admin", "member"]);
      table.timestamps();
      table.unique(["organisation_id", "user_id"]);
    });
  }

  async down() {
    await Schema.dropIfExists("organisation_user");
  }
}
