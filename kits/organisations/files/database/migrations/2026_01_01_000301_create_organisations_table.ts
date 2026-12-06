import { Migration, Schema } from "@coven-js/coven";

// Organisations — workspaces, teams, schools: their name.
export default class extends Migration {
  async up() {
    await Schema.create("organisations", (table) => {
      table.id();
      table.string("name");
      table.timestamps();
    });
  }

  async down() {
    await Schema.dropIfExists("organisations");
  }
}
