import { Migration, Schema } from "@hex-js/hex";

// Password reset tokens (H22), as Laravel's: one an email, kept only as its SHA-256, and when it was made — a
// token lasts 60 minutes (config/auth.ts).
export default class extends Migration {
  async up() {
    await Schema.create("password_reset_tokens", (table) => {
      table.string("email").primary();
      table.string("token");
      table.timestamp("created_at").nullable();
    });
  }

  async down() {
    await Schema.dropIfExists("password_reset_tokens");
  }
}
