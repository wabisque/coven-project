import { Migration, Schema } from "@hex-js/hex";

// An organisation's credit notes (I1): ours, made from an issued invoice, or a supplier's, made from a bill (`kind` says
// which, as the document's does). It's in the books from the start, numbered from the books' settings (I8) or with the
// supplier's own number; its entry reverses the document's for the amounts it credits. Voiding takes the entry out
// (`entry_id` null, `voided_at` set); the note stays and its number isn't used again.
export default class extends Migration {
  async up() {
    await Schema.create("credit_notes", (table) => {
      table.id();
      table.foreignId("organisation_id").constrained().cascadeOnDelete();
      table.string("kind", 10);
      table.string("number", 50);
      table.foreignId("document_id").constrained("documents").restrictOnDelete();
      table.foreignId("contact_id").constrained("contacts").restrictOnDelete();
      table.date("date");
      table.string("reason", 200);
      table.boolean("prices_include_tax").default(false);
      table.foreignId("entry_id").nullable().constrained("entries").nullOnDelete();
      table.foreignId("issued_by").nullable().constrained("users").nullOnDelete();
      table.timestamp("issued_at").nullable();
      table.foreignId("voided_by").nullable().constrained("users").nullOnDelete();
      table.timestamp("voided_at").nullable();
      table.timestamps();
      table.index(["organisation_id", "kind", "date"]);
      table.index(["organisation_id", "kind", "number"]);
    });
  }

  async down() {
    await Schema.dropIfExists("credit_notes");
  }
}
