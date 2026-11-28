import { Migration, Schema } from "@hex-js/hex";

// An organisation's chart of accounts (G1–G10): each account's code (optional) and name, each of them its own in the
// organisation, its type and sub-type, the currency it's kept in (the organisation's own unless it's an asset or a
// liability, G7), a description, and where its cash goes in the cash flow statement when the sub-type's own isn't
// right (P11). The system's own accounts (receivables, payables, retained earnings, opening balance equity) can be
// renamed but not archived or deleted; an archived account is hidden, its entries staying (G5).
export default class extends Migration {
  async up() {
    await Schema.create("accounts", (table) => {
      table.id();
      table.foreignId("organisation_id").constrained().cascadeOnDelete();
      table.string("code", 20).nullable();
      table.string("name");
      table.enum("type", ["asset", "liability", "equity", "income", "expense"]);
      table.string("sub_type", 50);
      table.char("currency", 3);
      table.string("description", 500).default("");
      table.enum("cash_flow", ["operating", "investing", "financing"]).nullable();
      table.boolean("system").default(false);
      table.boolean("archived").default(false);
      table.timestamps();
      table.unique(["organisation_id", "name"]);
      table.unique(["organisation_id", "code"]);
    });
  }

  async down() {
    await Schema.dropIfExists("accounts");
  }
}
