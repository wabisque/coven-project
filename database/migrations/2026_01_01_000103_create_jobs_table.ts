import { Migration, Schema } from "@coven-js/coven";

export default class extends Migration {
  async up() {
    await Schema.create("jobs", (table) => {
      table.id();
      table.string("queue").index();
      table.longText("payload");
      table.unsignedTinyInteger("attempts");
      table.unsignedBigInteger("reserved_at").nullable();
      table.unsignedBigInteger("available_at");
      table.unsignedBigInteger("created_at");
    });
  }

  async down() {
    await Schema.dropIfExists("jobs");
  }
}
