import Account from "#app/Models/Account";
import Contact from "#app/Models/Contact";
import Organisation from "#app/Models/Organisation";
import TaxRate from "#app/Models/TaxRate";
import ChartTemplate from "#app/Support/ChartTemplate";

// The sample books' customers and suppliers (the stub's sample.ts), for the established organisation.
const CONTACTS = [
  { name: "Accra Wholesale", kind: "customer", email: "accounts@accrawholesale.test", phone: "030 555 0101", address: "Makola Market, Accra", tin: "C0004417721", terms: 30, notes: "" },
  { name: "Adom Traders", kind: "both", email: "adom@traders.test", phone: "020 555 0110", address: "", tin: "", terms: 30, notes: "Buys our seconds, and sells us packaging now and then." },
  { name: "Harbor Studio", kind: "customer", email: "billing@harbor.test", phone: "", address: "", tin: "", terms: 30, notes: "Pays in dollars, into the Ecobank USD account." },
  { name: "Kumasi Traders", kind: "customer", email: "orders@kumasitraders.test", phone: "032 555 0142", address: "Adum, Kumasi", tin: "C0007654321", terms: 14, notes: "" },
  { name: "Tamale Stores", kind: "customer", email: "", phone: "037 555 0163", address: "Central Market, Tamale", tin: "GHA-712345678-3", terms: 30, notes: "" },
  { name: "Tema Supplies", kind: "supplier", email: "sales@temasupplies.test", phone: "030 555 0120", address: "Community 1, Tema", tin: "C0002233445", terms: 30, notes: "Our main stock supplier." },
  { name: "Volta Packaging", kind: "supplier", email: "orders@voltapack.test", phone: "", address: "", tin: "", terms: 14, notes: "" },
] as const;

// What a new organisation's books start from: its chart (G10), and the tax rates every organisation starts with (I3) —
// Ghana's VAT, 20% on the price since January 2026, the default; zero-rated supplies, such as exports; and exempt
// ones, with no tax and no account. The established organisation (`sample`) has the sample books' extras besides, and
// is the one place later steps add the sample year's entries to.
export default class StarterBooks {
  // The sample books' customers and suppliers.
  static readonly contacts = CONTACTS;

  static async start(organisation: Organisation, options: { sample?: boolean } = {}): Promise<void> {
    await ChartTemplate.start(organisation, options);
    await StarterBooks.rates(organisation);

    if(options.sample)
      await Contact.query().insert(CONTACTS.map((contact) => ({ ...contact, organisation_id: organisation.id })));
  }

  // The three tax rates every organisation starts with, VAT on the chart's VAT account.
  private static async rates(organisation: Organisation): Promise<void> {
    const vat = await Account.where("organisation_id", organisation.id).where("code", "2100").first();

    await TaxRate.query().insert([
      { organisation_id: organisation.id, name: "VAT 20%", rate: 2000, account_id: vat?.id ?? null, is_default: 1 },
      { organisation_id: organisation.id, name: "Zero-rated", rate: 0, account_id: vat?.id ?? null, is_default: 0 },
      { organisation_id: organisation.id, name: "Exempt", rate: 0, account_id: null, is_default: 0 },
    ]);
  }

  // Starts the books of organisations that were made before there were books to start: one with no accounts gets the chart and the tax
  // rates, one with a chart but no tax rates gets the rates; one with both is left as it is. How many were given what. Nothing in it
  // is changed or removed, so it's safe to run again.
  static async backfill(): Promise<{ started: number; rated: number }> {
    const done = { started: 0, rated: 0 };

    for(const organisation of (await Organisation.query().get()).all()) {
      if(!await organisation.related("accounts").exists()) {
        await StarterBooks.start(organisation);
        done.started++;
      } else if(!await organisation.related("taxRates").exists()) {
        await StarterBooks.rates(organisation);
        done.rated++;
      }
    }

    return done;
  }
}
