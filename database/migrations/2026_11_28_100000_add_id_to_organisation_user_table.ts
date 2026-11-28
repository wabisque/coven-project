import { Migration, Schema } from "@hex-js/hex";

// A membership of its own id (H26): what a policy and a route name it by, and what the invitations' and members'
// calls will carry. Its organisation and user stay unique together, as the primary key made them.
export default class extends Migration {
  async up() {
    // A blueprint adds its columns before its other changes, so the primary key goes first, in a step of its own —
    // the unique key before it, so the foreign keys still have an index.
    await Schema.table("organisation_user", (table) => {
      table.unique(["organisation_id", "user_id"]);
      table.dropPrimary();
    });
    await Schema.table("organisation_user", (table) => {
      table.id().first();
    });
  }

  async down() {
    await Schema.table("organisation_user", (table) => {
      table.dropColumn("id");
    });
    await Schema.table("organisation_user", (table) => {
      table.primary(["organisation_id", "user_id"]);
      table.dropUnique(["organisation_id", "user_id"]);
    });
  }
}
