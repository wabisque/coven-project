import { Migration, Schema } from "@coven-js/coven";

// The cache, as Laravel's: each value's key, the value as JSON, and when it expires — what the "database"
// store keeps, the rate limiter's counts among them. Made by `coven make:cache-table`.
export default class extends Migration {
  async up() {
    await Schema.create("cache", (table) => {
      table.string("key").primary();
      table.mediumText("value");
      table.bigInteger("expiration").index();
    });
  }

  async down() {
    await Schema.dropIfExists("cache");
  }
}
