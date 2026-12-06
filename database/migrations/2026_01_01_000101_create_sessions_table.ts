import { Migration, Schema } from "@coven-js/coven";

// Sessions, as Laravel's: each one's id, the user it's for, the browser's IP address and user agent, what
// it holds, and when it was last used — made by `coven make:session-table`.
export default class extends Migration {
  async up() {
    await Schema.create("sessions", (table) => {
      table.string("id").primary();
      table.foreignId("user_id").nullable().index();
      table.string("ip_address", 45).nullable();
      table.text("user_agent").nullable();
      table.longText("payload");
      table.integer("last_activity").index();
    });
  }

  async down() {
    await Schema.dropIfExists("sessions");
  }
}
