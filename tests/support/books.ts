import type { TestClient } from "@hex-js/testing";
import Account from "#app/Models/Account";
import Contact from "#app/Models/Contact";
import Organisation from "#app/Models/Organisation";
import type User from "#app/Models/User";
import TaxRate from "#app/Models/TaxRate";
import StarterBooks from "#app/Support/StarterBooks";
import OrganisationFactory from "#database/factories/OrganisationFactory";
import UserFactory from "#database/factories/UserFactory";

// What the books' tests share: Mensah & Sons (the sample chart and contacts) with Ama its owner, Kofi an admin, Abena an
// accountant and Efua a viewer, and Esi's Bakery; signing in as each; and a year of entries to read the reports from.
export async function world() {
  const mensah = await OrganisationFactory.new().create({ name: "Mensah & Sons Trading" });
  const bakery = await OrganisationFactory.new().create({ name: "Esi's Bakery" });
  const person = (name: string, organisation: Organisation) =>
    UserFactory.new().create({ name, email: `${name.toLowerCase()}@mensah.test`, current_organisation_id: organisation.id });
  const people = {
    Ama: await person("Ama", mensah),
    Kofi: await person("Kofi", mensah),
    Abena: await person("Abena", mensah),
    Efua: await person("Efua", mensah),
    Esi: await person("Esi", bakery),
  };

  await mensah.related("members").attach(people.Ama, { role: "owner" });
  await mensah.related("members").attach(people.Kofi, { role: "admin" });
  await mensah.related("members").attach(people.Abena, { role: "accountant" });
  await mensah.related("members").attach(people.Efua, { role: "viewer" });
  await bakery.related("members").attach(people.Esi, { role: "owner" });
  await StarterBooks.start(mensah, { sample: true });
  await StarterBooks.start(bakery);

  return { mensah, bakery, people };
}

// Signing in and out of one test client, remembering who's in.
export function signer(client: TestClient) {
  let signedInAs: number | null = null;

  return {
    forget() {
      signedInAs = null;
    },
    async signIn(user: User) {
      if(signedInAs)
        (await client.postJson("/api/logout")).assertNoContent();

      signedInAs = user.id;
      (await client.postJson("/api/login", { email: user.email, password: "password" })).assertOk();
    },
  };
}

export const path = (organisation: Organisation, rest = "") => `/api/organisations/${organisation.id}${rest}`;
export const account = (organisation: Organisation, code: string) => Account.where("organisation_id", organisation.id).where("code", code).firstOrFail();
export const contact = (organisation: Organisation, name: string) => Contact.where("organisation_id", organisation.id).where("name", name).firstOrFail();

// A line, in an account's minor units.
export const line = (accountId: number, debit: number, credit = 0, more: object = {}) => ({ account_id: accountId, memo: "", debit, credit, contact_id: null, due_date: null, ...more });

// Records entries as the owner, numbering them JE-0001 on from `first`: each a date, a description, its lines and its rate.
export async function record(client: TestClient, organisation: Organisation, entries: readonly (readonly [string, string, readonly object[], number | null])[], first = 1) {
  for(const [index, [date, description, lines, rate]] of entries.entries())
    (await client.postJson(path(organisation, "/entries"), { date, reference: `JE-${String(first + index).padStart(4, "0")}`, description, rate, lines })).assertCreated();
}

// A year's books, recorded as the owner would: capital, sales in cedis and dollars, rent, and the year before's sales.
//   2025-12-15  sale             Dr cash 30000 · Cr sales 30000
//   2026-01-05  capital          Dr cash 100000 · Cr owner's equity 100000
//   2026-03-10  sale             Dr cash 50000 · Cr sales 50000
//   2026-05-01  dollars paid in  Dr dollar account US$100.00 · Cr owner's equity 120000, at 12
//   2026-09-01  dollar sale      Dr dollar account US$10.00 · Cr sales 13000, at 13
//   2026-10-15  sale             Dr cash 5000 · Cr sales 5000
//   2026-10-20  rent             Dr rent 2000 · Cr cash 2000
// Cash on hand ends at 183000, the dollar account at 11000 cents (143000 at 13, recorded at 133000: a gain of 10000).
export async function book(client: TestClient, organisation: Organisation) {
  const cash = (await account(organisation, "1000")).id;
  const dollars = (await account(organisation, "1030")).id;
  const equity = (await account(organisation, "3000")).id;
  const sales = (await account(organisation, "4000")).id;
  const rent = (await account(organisation, "6000")).id;

  await record(client, organisation, [
    ["2025-12-15", "Sale", [line(cash, 30000), line(sales, 0, 30000)], null],
    ["2026-01-05", "Capital", [line(cash, 100000), line(equity, 0, 100000)], null],
    ["2026-03-10", "Sale", [line(cash, 50000), line(sales, 0, 50000)], null],
    ["2026-05-01", "Dollars paid in", [line(dollars, 10000), line(equity, 0, 120000)], 12],
    ["2026-09-01", "Dollar sale", [line(dollars, 1000), line(sales, 0, 13000)], 13],
    ["2026-10-15", "Sale", [line(cash, 5000), line(sales, 0, 5000)], null],
    ["2026-10-20", "Rent", [line(rent, 2000), line(cash, 0, 2000)], null],
  ]);
}

// What customers owe and suppliers are owed, on 2026-11-02, from entries through the API:
//   Accra Wholesale   10000 due 06-30 (over 90 days), 6000 due 09-14 (49), 4000 due 11-19 (not yet), paid 12000 on 10-25
//   Kumasi Traders    3000 due 10-01 (32 days)
//   Tamale Stores     paid 2000 with nothing owed: a credit
//   Tema Supplies     a bill of 5000 due 10-20 (13 days), on Payables
// Receivables add up to 9000, Payables to 5000.
export async function owing(client: TestClient, organisation: Organisation) {
  const cash = (await account(organisation, "1000")).id;
  const sales = (await account(organisation, "4000")).id;
  const receivable = (await account(organisation, "1100")).id;
  const payable = (await account(organisation, "2000")).id;
  const stock = (await account(organisation, "1200")).id;
  const accra = (await contact(organisation, "Accra Wholesale")).id;
  const kumasi = (await contact(organisation, "Kumasi Traders")).id;
  const tamale = (await contact(organisation, "Tamale Stores")).id;
  const tema = (await contact(organisation, "Tema Supplies")).id;
  const owed = (contactId: number, debit: number, due: string) => line(receivable, debit, 0, { contact_id: contactId, due_date: due });
  const paid = (contactId: number, credit: number) => line(receivable, 0, credit, { contact_id: contactId });

  await record(client, organisation, [
    ["2026-06-01", "Goods to Accra Wholesale", [owed(accra, 10000, "2026-06-30"), line(sales, 0, 10000)], null],
    ["2026-08-15", "More goods to Accra Wholesale", [owed(accra, 6000, "2026-09-14"), line(sales, 0, 6000)], null],
    ["2026-09-01", "Goods to Kumasi Traders", [owed(kumasi, 3000, "2026-10-01"), line(sales, 0, 3000)], null],
    ["2026-09-20", "Packaging from Tema Supplies", [line(stock, 5000), line(payable, 0, 5000, { contact_id: tema, due_date: "2026-10-20" })], null],
    ["2026-10-20", "Goods to Accra Wholesale again", [owed(accra, 4000, "2026-11-19"), line(sales, 0, 4000)], null],
    ["2026-10-25", "Accra Wholesale pays", [line(cash, 12000), paid(accra, 12000)], null],
    ["2026-10-26", "Tamale Stores pays early", [line(cash, 2000), paid(tamale, 2000)], null],
  ]);
}

// A tax rate of the organisation's by name ("VAT 20%", "Zero-rated", "Exempt").
export const taxRate = (organisation: Organisation, name: string) => TaxRate.where("organisation_id", organisation.id).where("name", name).firstOrFail();

// What the invoice form sends: a customer, a day and a due day, and a line of two at 50.00 on Sales with VAT. 12000 in all.
export async function invoiceInput(organisation: Organisation, more: object = {}) {
  return {
    contact_id: (await contact(organisation, "Accra Wholesale")).id,
    date: "2026-10-01",
    due_date: "2026-10-31",
    prices_include_tax: false,
    notes: "",
    lines: [{ description: "Goods", account_id: (await account(organisation, "4000")).id, quantity: 2, price: 5000, tax_rate_id: (await taxRate(organisation, "VAT 20%")).id }],
    ...more,
  };
}

// What the bill form sends: a supplier's number for it, a supplier, a day and a due day, and a line of rent with VAT.
export async function billInput(organisation: Organisation, more: object = {}) {
  return {
    number: "TS-4301",
    contact_id: (await contact(organisation, "Tema Supplies")).id,
    date: "2026-10-01",
    due_date: "2026-10-31",
    prices_include_tax: false,
    notes: "",
    lines: [{ description: "Stock", account_id: (await account(organisation, "1200")).id, quantity: 1, price: 10000, tax_rate_id: (await taxRate(organisation, "VAT 20%")).id }],
    ...more,
  };
}

// An invoice made and issued, or a bill made and entered, by the owner or whoever's signed in: its id.
export async function issued(client: TestClient, organisation: Organisation, kind: "invoice" | "bill", more: object = {}) {
  const made = await client.postJson(path(organisation, `/${kind}s`), kind == "invoice" ? await invoiceInput(organisation, more) : await billInput(organisation, more));

  made.assertCreated();
  (await client.postJson(path(organisation, `/${kind}s/${made.json("id")}/${kind == "invoice" ? "issue" : "enter"}`))).assertOk();

  return Number(made.json("id"));
}
