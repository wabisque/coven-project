import { Migration, Schema } from "@hex-js/hex";

// An organisation's tax rates (I3): a name of its own, its percentage in hundredths of a percent (2000 is 20%, 250 is
// 2.5%, so sums stay exact), and the Tax account its tax goes to, so the VAT summary shows it (none for a rate of
// nothing, like Exempt). One is the default for new lines; an archived one is hidden from new lines, those already
// using it keeping it. An account a rate names can't be deleted.
export default class extends Migration {
  async up() {
    await Schema.create("tax_rates", (table) => {
      table.id();
      table.foreignId("organisation_id").constrained().cascadeOnDelete();
      table.string("name");
      table.unsignedSmallInteger("rate");
      table.foreignId("account_id").nullable().constrained("accounts").restrictOnDelete();
      table.boolean("is_default").default(false);
      table.boolean("archived").default(false);
      table.timestamps();
      table.unique(["organisation_id", "name"]);
    });
  }

  async down() {
    await Schema.dropIfExists("tax_rates");
  }
}
