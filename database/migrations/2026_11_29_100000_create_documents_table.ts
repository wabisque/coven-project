import { Migration, Schema } from "@hex-js/hex";

// An organisation's invoices and bills (I1–I10): one table, `kind` saying which. A draft isn't in the books, has no entry,
// and for an invoice no number; issuing (or entering, for a bill) gives it its entry and, for an invoice, its number from
// the books' settings (I8); a bill has the supplier's own number from the start. `entry_id` is the entry it made, null again
// once it's voided (I6), which `voided_at` says. Who made, issued, changed, voided and sent it, and when, is kept; a user's
// name is read as it stands.
export default class extends Migration {
  async up() {
    await Schema.create("documents", (table) => {
      table.id();
      table.foreignId("organisation_id").constrained().cascadeOnDelete();
      table.string("kind", 10);
      table.string("number", 50).nullable();
      table.foreignId("contact_id").constrained("contacts").restrictOnDelete();
      table.date("date");
      table.date("due_date");
      table.boolean("prices_include_tax").default(false);
      table.text("notes").nullable();
      table.foreignId("entry_id").nullable().constrained("entries").nullOnDelete();
      table.foreignId("created_by").nullable().constrained("users").nullOnDelete();
      table.foreignId("issued_by").nullable().constrained("users").nullOnDelete();
      table.timestamp("issued_at").nullable();
      table.foreignId("changed_by").nullable().constrained("users").nullOnDelete();
      table.timestamp("changed_at").nullable();
      table.foreignId("voided_by").nullable().constrained("users").nullOnDelete();
      table.timestamp("voided_at").nullable();
      table.foreignId("sent_by").nullable().constrained("users").nullOnDelete();
      table.timestamp("sent_at").nullable();
      table.timestamps();
      table.index(["organisation_id", "kind", "date"]);
      table.index(["organisation_id", "kind", "number"]);
    });
  }

  async down() {
    await Schema.dropIfExists("documents");
  }
}
