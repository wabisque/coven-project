import { Migration, Schema } from "@hex-js/hex";

// An organisation's journal entries (T1–T5): the day, a reference of its own, a description, and the rate — base
// currency per unit of the one other currency its lines may be in (T4). `is_opening` marks the entry that holds the
// opening balances (T9). An entry made by a document (an invoice, a bill, a payment, a credit note; I) says which in
// `source_type` and `source_id`, and is changed only through it. Who recorded it and last changed it is kept (T5); a
// user's name is read as it stands.
export default class extends Migration {
  async up() {
    await Schema.create("entries", (table) => {
      table.id();
      table.foreignId("organisation_id").constrained().cascadeOnDelete();
      table.date("date");
      table.string("reference", 50);
      table.string("description");
      table.decimal("rate", 18, 8).nullable();
      table.boolean("is_opening").default(false);
      table.string("source_type", 20).nullable();
      table.unsignedBigInteger("source_id").nullable();
      table.foreignId("recorded_by").nullable().constrained("users").nullOnDelete();
      table.foreignId("changed_by").nullable().constrained("users").nullOnDelete();
      table.timestamp("changed_at").nullable();
      table.timestamps();
      table.unique(["organisation_id", "reference"]);
      table.index(["organisation_id", "date"]);
    });
  }

  async down() {
    await Schema.dropIfExists("entries");
  }
}
