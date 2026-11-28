import { Migration, Schema } from "@hex-js/hex";

// Invitations to join an organisation (S9, H26): to an email, with a role, from someone, the day it was sent —
// it expires seven days on. Only the SHA-256 of its link's token is kept, as password resets' (H22): a row read
// from the table, or listed to an admin, accepts for no one. An email is invited to an organisation once; an
// expired invitation's row stays, so its link's page can still say whose it was and whom to ask.
export default class extends Migration {
  async up() {
    await Schema.create("organisation_invitations", (table) => {
      table.id();
      table.foreignId("organisation_id").constrained().cascadeOnDelete();
      table.string("email");
      table.enum("role", ["admin", "accountant", "viewer"]);
      table.foreignId("invited_by").nullable().constrained("users").nullOnDelete();
      table.char("token", 64).unique();
      table.timestamp("sent_at");
      table.timestamps();
      table.unique(["organisation_id", "email"]);
    });
  }

  async down() {
    await Schema.dropIfExists("organisation_invitations");
  }
}
