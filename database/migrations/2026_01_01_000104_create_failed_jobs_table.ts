import { Migration, Schema } from "@coven-js/coven";

export default class extends Migration {
  async up() {
    await Schema.create("failed_jobs", (table) => {
      table.id();
      table.string("uuid").unique();
      table.text("connection");
      table.text("queue");
      table.longText("payload");
      table.longText("exception");
      table.unsignedBigInteger("failed_at");
    });
  }

  async down() {
    await Schema.dropIfExists("failed_jobs");
  }
}
