import { Migration, Schema } from "@coven-js/coven";

export default class extends Migration {
  async up() {
    await Schema.create("notifications", (table) => {
      table.uuid("id").primary();
      table.string("type");
      table.string("notifiable_type");
      table.unsignedBigInteger("notifiable_id");
      table.text("data");
      table.timestamp("read_at", 3).nullable();
      table.timestamp("created_at", 3);
      table.timestamp("updated_at", 3);
      table.index(["notifiable_type", "notifiable_id"]);
    });
  }

  async down() {
    await Schema.dropIfExists("notifications");
  }
}
