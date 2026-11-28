import assert from "node:assert/strict";
import { after, afterEach, beforeEach, test } from "node:test";
import { createTestClient, useDatabase } from "@hex-js/testing";
import Account from "#app/Models/Account";
import Contact from "#app/Models/Contact";
import Entry from "#app/Models/Entry";
import EntryLine from "#app/Models/EntryLine";
import Organisation from "#app/Models/Organisation";
import type User from "#app/Models/User";
import StarterBooks from "#app/Support/StarterBooks";
import Today from "#app/Support/Today";
import { createApp } from "#bootstrap/app";
import OrganisationFactory from "#database/factories/OrganisationFactory";
import UserFactory from "#database/factories/UserFactory";

// An organisation's journal (T1–T8): GET, POST /api/organisations/{organisation}/entries, GET …/entries/{entry},
// PATCH, DELETE, GET …/entries/setup, GET …/accounts/{account}/entries. Everyone in it reads; those who record change;
// another organisation's ids are a 404 on each. Each test rolled back.
const app = createApp();
const client = await createTestClient(app);

useDatabase(app);
beforeEach(async () => {
  signedInAs = null;
  Today.set("2026-11-02");
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
afterEach(() => Today.set(null));
after(() => client.close());

let signedInAs: number | null = null;

const VIEWER = "Viewers can't change the books. The owner or an admin can give you another role.";

// Mensah & Sons (the sample chart and contacts): Ama owner, Kofi admin, Abena accountant, Efua viewer; Esi's Bakery.
async function world() {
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

async function signIn(user: User) {
  if(signedInAs)
    (await client.postJson("/api/logout")).assertNoContent();

  signedInAs = user.id;
  (await client.postJson("/api/login", { email: user.email, password: "password" })).assertOk();
}

const path = (organisation: Organisation, rest = "") => `/api/organisations/${organisation.id}${rest}`;
const account = (organisation: Organisation, code: string) => Account.where("organisation_id", organisation.id).where("code", code).firstOrFail();
const contact = (organisation: Organisation, name: string) => Contact.where("organisation_id", organisation.id).where("name", name).firstOrFail();

// A line, in an account's minor units.
const line = (accountId: number, debit: number, credit = 0, more: object = {}) => ({ account_id: accountId, memo: "", debit, credit, contact_id: null, due_date: null, ...more });

// A sale for cash: debit Cash on hand, credit Sales.
async function sale(organisation: Organisation, more: object = {}) {
  const cash = await account(organisation, "1000");
  const sales = await account(organisation, "4000");

  return { date: "2026-10-15", reference: "JE-0001", description: "Cash sale", rate: null, lines: [line(cash.id, 5000), line(sales.id, 0, 5000)], ...more };
}

test("recording one: 201, the entry as kept — lines in order, who recorded it, no rate, not the opening balances", async () => {
  const { mensah, people } = await world();

  await signIn(people.Abena);

  const response = await client.postJson(path(mensah, "/entries"), await sale(mensah, { reference: "  JE-0001 ", description: " Cash sale " }));
  const cash = await account(mensah, "1000");

  response.assertCreated().assertJsonPath("reference", "JE-0001").assertJsonPath("description", "Cash sale").assertJsonPath("date", "2026-10-15")
    .assertJsonPath("rate", null).assertJsonPath("opening", false).assertJsonPath("recorded_by", "Abena").assertJsonPath("changed_by", null)
    .assertJsonPath("source", null).assertJsonPath("lines.0.account_id", cash.id).assertJsonPath("lines.0.debit", 5000).assertJsonPath("lines.1.credit", 5000);
  assert.equal((response.json("lines") as unknown[]).length, 2);
});

test("a viewer: 403 in the stub's words, before what's wrong with the entry is said; not in it: 404; not signed in: 401", async () => {
  const { mensah, people } = await world();

  (await client.postJson(path(mensah, "/entries"), await sale(mensah))).assertUnauthorised();
  await signIn(people.Efua);
  (await client.postJson(path(mensah, "/entries"), await sale(mensah))).assertForbidden().assertJsonPath("message", VIEWER);
  (await client.postJson(path(mensah, "/entries"), { lines: [] })).assertForbidden();
  await signIn(people.Esi);
  (await client.postJson(path(mensah, "/entries"), await sale(mensah))).assertNotFound();
  (await client.getJson(path(mensah, "/entries"))).assertNotFound();
  assert.equal(await Entry.where("organisation_id", mensah.id).exists(), false);
});

test("what recording does to the books: balances on the chart on each account's normal side, has_entries, and the organisation has transactions", async () => {
  const { mensah, people } = await world();

  await signIn(people.Ama);
  (await client.getJson(path(mensah, "/settings"))).assertJsonPath("has_transactions", false);
  (await client.postJson(path(mensah, "/entries"), await sale(mensah))).assertCreated();

  const accounts = (await client.getJson(path(mensah, "/accounts"))).json("accounts") as { code: string; balance: number; base_balance: number; has_entries: boolean }[];
  const by = (code: string) => accounts.find((one) => one.code == code);

  assert.deepEqual([by("1000")?.balance, by("1000")?.base_balance, by("1000")?.has_entries], [5000, 5000, true]);
  assert.deepEqual([by("4000")?.balance, by("4000")?.has_entries], [5000, true]);
  assert.deepEqual([by("6000")?.balance, by("6000")?.has_entries], [0, false]);
  (await client.getJson(path(mensah, "/settings"))).assertJsonPath("has_transactions", true);
});

test("a description missing, a day that isn't one, a reference missing or taken, fewer than two lines: 422 on each, in the stub's words", async () => {
  const { mensah, people } = await world();

  await signIn(people.Ama);
  (await client.postJson(path(mensah, "/entries"), await sale(mensah))).assertCreated();

  const refused = async (change: object, errors: Record<string, string>) =>
    (await client.postJson(path(mensah, "/entries"), await sale(mensah, { reference: "JE-0002", ...change }))).assertUnprocessable().assertJsonValidationErrors(errors);

  await refused({ description: "  " }, { description: "Describe what the entry is for." });
  await refused({ date: "2026-02-30" }, { date: "Enter the entry's date." });
  await refused({ date: "" }, { date: "Enter the entry's date." });
  await refused({ reference: " " }, { reference: "Enter a reference." });
  await refused({ reference: "je-0001" }, { reference: "JE-0001 is already used by “Cash sale”." });
  await refused({ lines: [line((await account(mensah, "1000")).id, 100)] }, { lines: "An entry needs at least two lines." });
  await refused({ lines: [] }, { lines: "An entry needs at least two lines." });
  assert.equal(await Entry.where("organisation_id", mensah.id).count(), 1);
});

test("a line with no account or an unknown one, an archived account, both a debit and a credit or neither, a negative or fractional amount: 422 on `lines`", async () => {
  const { mensah, bakery, people } = await world();
  const cash = await account(mensah, "1000");
  const sales = await account(mensah, "4000");
  const van = await account(mensah, "1520");
  const theirs = await account(bakery, "4000");

  await signIn(people.Ama);

  const refused = async (lines: object[], message: string) =>
    (await client.postJson(path(mensah, "/entries"), await sale(mensah, { lines }))).assertUnprocessable().assertJsonValidationErrors({ lines: message });

  await refused([line(cash.id, 100), { ...line(sales.id, 0, 100), account_id: null }], "Choose an account for each line.");
  await refused([line(cash.id, 100), line(999999, 0, 100)], "Choose an account for each line.");
  await refused([line(cash.id, 100), line(theirs.id, 0, 100)], "Choose an account for each line.");
  await refused([line(cash.id, 100), line(van.id, 0, 100)], "Delivery van (sold) is archived; restore it to record on it.");
  await refused([line(cash.id, 100), line(sales.id, 100, 100)], "Each line needs a debit or a credit.");
  await refused([line(cash.id, 100), line(sales.id, 0, 0)], "Each line needs a debit or a credit.");
  await refused([line(cash.id, 100), line(sales.id, 0, -100)], "Each line needs a debit or a credit.");
  await refused([line(cash.id, 100.5), line(sales.id, 0, 100)], "Each line needs a debit or a credit.");
});

test("debits and credits that differ: 422 on `balance`, by how much", async () => {
  const { mensah, people } = await world();
  const cash = await account(mensah, "1000");
  const sales = await account(mensah, "4000");

  await signIn(people.Ama);
  (await client.postJson(path(mensah, "/entries"), await sale(mensah, { lines: [line(cash.id, 12345), line(sales.id, 0, 10000)] })))
    .assertUnprocessable().assertJsonValidationErrors({ balance: "Debits and credits differ by 23.45." });
});

test("a line in another currency: its base amount is kept at the rate, the balance is in each currency, the chart values it at the latest rate (G7)", async () => {
  const { mensah, people } = await world();
  const dollars = await account(mensah, "1030");
  const sales = await account(mensah, "4000");

  await signIn(people.Ama);
  (await client.postJson(path(mensah, "/entries"), await sale(mensah, { description: "Dollar sale", lines: [line(dollars.id, 10000), line(sales.id, 0, 115000)], rate: 11.5 })))
    .assertCreated().assertJsonPath("rate", 11.5);
  assert.deepEqual((await EntryLine.where("account_id", dollars.id).first())?.base_debit, 115000);

  (await client.postJson(path(mensah, "/entries"), await sale(mensah, { reference: "JE-0002", description: "Dollars at a better rate", lines: [line(dollars.id, 10000), line(sales.id, 0, 120000)], rate: 12 }))).assertCreated();

  const row = ((await client.getJson(path(mensah, "/accounts"))).json("accounts") as { code: string; balance: number; base_balance: number }[]).find((one) => one.code == "1030");

  // 20000 dollars' cents, valued at the latest rate, 12 (not what it was recorded at, 235000).
  assert.deepEqual([row?.balance, row?.base_balance], [20000, 240000]);
});

test("the rate is needed for another currency, and only one other currency in an entry; a rate with none is dropped", async () => {
  const { mensah, people } = await world();
  const dollars = await account(mensah, "1030");
  const sales = await account(mensah, "4000");
  const cash = await account(mensah, "1000");

  await signIn(people.Ama);
  await client.postJson(path(mensah, "/accounts"), { type: "asset", sub_type: "Cash and bank", name: "Pounds", code: "1040", currency: "GBP", description: "", cash_flow: null });

  const pounds = await account(mensah, "1040");

  (await client.postJson(path(mensah, "/entries"), await sale(mensah, { lines: [line(dollars.id, 10000), line(sales.id, 0, 115000)], rate: null })))
    .assertUnprocessable().assertJsonValidationErrors({ rate: "Enter the rate for USD." });
  (await client.postJson(path(mensah, "/entries"), await sale(mensah, { lines: [line(dollars.id, 10000), line(pounds.id, 0, 10000)], rate: 1 })))
    .assertUnprocessable().assertJsonValidationErrors({ lines: "An entry can have lines in one other currency at most." });
  (await client.postJson(path(mensah, "/entries"), await sale(mensah, { rate: 99 }))).assertCreated().assertJsonPath("rate", null);
  assert.ok(cash);
});

test("lines on Receivables and Payables name their contact, and a charge its due date (K4)", async () => {
  const { mensah, people } = await world();
  const receivable = await account(mensah, "1100");
  const sales = await account(mensah, "4000");
  const cash = await account(mensah, "1000");
  const kumasi = await contact(mensah, "Kumasi Traders");
  const tema = await contact(mensah, "Tema Supplies");
  const adom = await contact(mensah, "Adom Traders");

  await signIn(people.Ama);

  const charge = (more: object) => sale(mensah, { lines: [line(receivable.id, 1000, 0, { contact_id: kumasi.id, due_date: "2026-11-14", ...more }), line(sales.id, 0, 1000)] });
  const refused = async (more: object, message: string) =>
    (await client.postJson(path(mensah, "/entries"), await charge(more))).assertUnprocessable().assertJsonValidationErrors({ lines: message });

  await refused({ contact_id: null }, "Choose the customer for the Accounts receivable line.");
  await refused({ contact_id: tema.id }, "Tema Supplies is a supplier: the Accounts receivable line needs a customer.");
  await refused({ due_date: null }, "Enter when the Accounts receivable line is due.");
  await refused({ due_date: "2026-10-01" }, "The Accounts receivable line can't be due before the entry's date.");
  await kumasi.update({ archived: true });
  await refused({}, "Kumasi Traders is archived; restore them to record with them.");
  await kumasi.update({ archived: false });
  (await client.postJson(path(mensah, "/entries"), await charge({ contact_id: adom.id }))).assertCreated().assertJsonPath("lines.0.contact_id", adom.id).assertJsonPath("lines.0.due_date", "2026-11-14");

  // A payment — a credit on Receivables — has no due date; a line elsewhere has no contact, whatever was sent.
  const payment = await sale(mensah, { reference: "JE-0002", lines: [line(cash.id, 400, 0, { contact_id: kumasi.id, due_date: "2026-11-30" }), line(receivable.id, 0, 400, { contact_id: kumasi.id, due_date: "2026-11-30" })] });

  (await client.postJson(path(mensah, "/entries"), payment)).assertCreated().assertJsonPath("lines.0.contact_id", null).assertJsonPath("lines.0.due_date", null).assertJsonPath("lines.1.contact_id", kumasi.id).assertJsonPath("lines.1.due_date", null);
});

test("a contact lines name can only be archived, and keeps their side: a customer with lines on Receivables can't become only a supplier", async () => {
  const { mensah, people } = await world();
  const receivable = await account(mensah, "1100");
  const sales = await account(mensah, "4000");
  const accra = await contact(mensah, "Accra Wholesale");

  await signIn(people.Ama);
  (await client.postJson(path(mensah, "/entries"), await sale(mensah, { lines: [line(receivable.id, 1000, 0, { contact_id: accra.id, due_date: "2026-11-14" }), line(sales.id, 0, 1000)] }))).assertCreated();
  (await client.getJson(path(mensah, "/contacts"))).assertJsonPath("contacts.0.has_lines", true);
  (await client.deleteJson(path(mensah, `/contacts/${accra.id}`))).assertUnprocessable().assertJsonPath("message", "Lines name this contact, so they can only be archived.");
  (await client.patchJson(path(mensah, `/contacts/${accra.id}`), { name: "Accra Wholesale", kind: "supplier", terms: 30 }))
    .assertUnprocessable().assertJsonValidationErrors({ kind: "They have lines on Receivables, so they stay a customer (or both)." });
  (await client.patchJson(path(mensah, `/contacts/${accra.id}`), { name: "Accra Wholesale", kind: "both", terms: 30 })).assertOk();
});

test("an account with entries: its type, sub-type and currency are fixed, and it can only be archived", async () => {
  const { mensah, people } = await world();
  const sales = await account(mensah, "4000");

  await signIn(people.Ama);
  (await client.postJson(path(mensah, "/entries"), await sale(mensah))).assertCreated();
  (await client.getJson(path(mensah, "/accounts"))).assertJsonPath("accounts.16.has_entries", true);
  (await client.patchJson(path(mensah, `/accounts/${sales.id}`), { type: "income", sub_type: "Other income", name: "Sales", code: "4000", currency: "GHS", description: "", cash_flow: null }))
    .assertUnprocessable().assertJsonPath("message", "This account has entries, so its type, sub-type and currency can't change.");
  (await client.deleteJson(path(mensah, `/accounts/${sales.id}`))).assertUnprocessable().assertJsonPath("message", "This account has entries, so it can only be archived.");
  (await client.postJson(path(mensah, `/accounts/${sales.id}/archive`))).assertOk().assertJsonPath("archived", true).assertJsonPath("balance", 5000);
});

test("changing one: its lines are replaced, who changed it and when is kept, its own reference is no clash; a viewer: 403", async () => {
  const { mensah, people } = await world();
  const rent = await account(mensah, "6000");
  const cash = await account(mensah, "1000");

  await signIn(people.Abena);

  const made = await client.postJson(path(mensah, "/entries"), await sale(mensah));
  const id = made.json("id");

  await signIn(people.Kofi);

  const changed = await client.patchJson(path(mensah, `/entries/${id}`), await sale(mensah, { description: "Rent paid", lines: [line(rent.id, 700), line(cash.id, 0, 700)] }));

  changed.assertOk().assertJsonPath("description", "Rent paid").assertJsonPath("recorded_by", "Abena").assertJsonPath("changed_by", "Kofi").assertJsonPath("lines.0.account_id", rent.id).assertJsonPath("lines.0.debit", 700);
  assert.equal((changed.json("lines") as unknown[]).length, 2);
  assert.equal(await EntryLine.where("entry_id", Number(id)).count(), 2);
  assert.notEqual(changed.json("changed_at"), null);

  await signIn(people.Efua);
  (await client.patchJson(path(mensah, `/entries/${id}`), await sale(mensah))).assertForbidden().assertJsonPath("message", VIEWER);
});

test("an archived account, or contact, already on the entry can stay on it when it's changed", async () => {
  const { mensah, people } = await world();
  const cash = await account(mensah, "1000");
  const sales = await account(mensah, "4000");

  await signIn(people.Ama);

  const id = (await client.postJson(path(mensah, "/entries"), await sale(mensah))).json("id");

  await sales.update({ archived: true });
  (await client.patchJson(path(mensah, `/entries/${id}`), await sale(mensah, { description: "Cash sale, corrected", lines: [line(cash.id, 6000), line(sales.id, 0, 6000)] }))).assertOk().assertJsonPath("lines.0.debit", 6000);
  (await client.postJson(path(mensah, "/entries"), await sale(mensah, { reference: "JE-0002" })))
    .assertUnprocessable().assertJsonValidationErrors({ lines: "Sales is archived; restore it to record on it." });
});

test("the lock date: nothing is dated on or before it, and an entry on or before it can't be changed or removed (S7)", async () => {
  const { mensah, people } = await world();

  await signIn(people.Ama);

  const id = (await client.postJson(path(mensah, "/entries"), await sale(mensah, { date: "2026-09-10" }))).json("id");

  (await client.patchJson(path(mensah, "/books"), { reference_prefix: "JE-", next_reference: 2, invoice_prefix: "INV-", next_invoice: 1, credit_note_prefix: "CN-", next_credit_note: 1, lock_date: "2026-09-30" })).assertOk().assertJsonPath("lock_date", "2026-09-30");
  (await client.postJson(path(mensah, "/entries"), await sale(mensah, { reference: "JE-0002", date: "2026-09-30" })))
    .assertUnprocessable().assertJsonValidationErrors({ date: "The books are locked up to 2026-09-30: choose a later day." });
  (await client.postJson(path(mensah, "/entries"), await sale(mensah, { reference: "JE-0002", date: "2026-10-01" }))).assertCreated();
  (await client.patchJson(path(mensah, `/entries/${id}`), await sale(mensah, { date: "2026-10-05" })))
    .assertUnprocessable().assertJsonPath("message", "The books are locked up to 2026-09-30, so this entry can't be changed.");
  (await client.deleteJson(path(mensah, `/entries/${id}`)))
    .assertUnprocessable().assertJsonPath("message", "The books are locked up to 2026-09-30, so this entry can't be deleted.");
  (await client.getJson(path(mensah, `/entries/${id}`))).assertJsonPath("locked", true).assertJsonPath("lock_date", "2026-09-30");
});

test("deleting one: 204, its amounts come off every account; a viewer: 403; one in another organisation: 404", async () => {
  const { mensah, bakery, people } = await world();

  await signIn(people.Ama);

  const id = (await client.postJson(path(mensah, "/entries"), await sale(mensah))).json("id");

  await signIn(people.Efua);
  (await client.deleteJson(path(mensah, `/entries/${id}`))).assertForbidden();
  await signIn(people.Esi);
  (await client.deleteJson(path(bakery, `/entries/${id}`))).assertNotFound();
  await signIn(people.Ama);
  (await client.deleteJson(path(mensah, `/entries/${id}`))).assertNoContent();
  assert.equal(await Entry.where("id", Number(id)).exists(), false);
  assert.equal(await EntryLine.where("entry_id", Number(id)).exists(), false);
  assert.equal(((await client.getJson(path(mensah, "/accounts"))).json("accounts") as { code: string; balance: number }[]).find((one) => one.code == "1000")?.balance, 0);
});

test("the list: newest first, by day range, account and search, a page of 25, how many match and how many there are", async () => {
  const { mensah, people } = await world();
  const rent = await account(mensah, "6000");
  const cash = await account(mensah, "1000");

  await signIn(people.Ama);

  for(let day = 1; day <= 27; day++)
    (await client.postJson(path(mensah, "/entries"), await sale(mensah, { reference: `JE-${String(day).padStart(4, "0")}`, date: `2026-10-${String(day).padStart(2, "0")}`, description: day == 3 ? "Rent for October" : `Sale ${day}`, lines: day == 3 ? [line(rent.id, 5000), line(cash.id, 0, 5000)] : (await sale(mensah)).lines }))).assertCreated();

  const first = await client.getJson(path(mensah, "/entries"));

  first.assertOk().assertJsonPath("currency", "GHS").assertJsonPath("total", 27).assertJsonPath("recorded", 27).assertJsonPath("page", 1).assertJsonPath("page_size", 25)
    .assertJsonPath("rows.0.reference", "JE-0027").assertJsonPath("rows.0.date", "2026-10-27").assertJsonPath("rows.0.amount", 5000).assertJsonPath("rows.0.accounts", ["Cash on hand", "Sales"]);
  assert.equal((first.json("rows") as unknown[]).length, 25);
  (await client.getJson(path(mensah, "/entries?page=2"))).assertJsonPath("page", 2).assertJsonPath("rows.1.reference", "JE-0001");
  (await client.getJson(path(mensah, "/entries?page=99"))).assertJsonPath("page", 2);
  (await client.getJson(path(mensah, "/entries?from=2026-10-05&to=2026-10-07"))).assertJsonPath("total", 3).assertJsonPath("recorded", 27);
  (await client.getJson(path(mensah, `/entries?account=${rent.id}`))).assertJsonPath("total", 1).assertJsonPath("rows.0.description", "Rent for October");
  (await client.getJson(path(mensah, "/entries?search=RENT"))).assertJsonPath("total", 1);
  (await client.getJson(path(mensah, "/entries?search=JE-002"))).assertJsonPath("total", 8);
  (await client.getJson(path(mensah, "/entries?search=%25"))).assertJsonPath("total", 0);
});

test("an entry's page: each line with its account and contact and its base amounts, the totals, the rate's currency, whether it's locked (T7)", async () => {
  const { mensah, people } = await world();
  const dollars = await account(mensah, "1030");
  const sales = await account(mensah, "4000");

  await signIn(people.Efua);
  await signIn(people.Ama);

  const id = (await client.postJson(path(mensah, "/entries"), await sale(mensah, { lines: [line(dollars.id, 10000), line(sales.id, 0, 115000)], rate: 11.5 }))).json("id");

  await signIn(people.Efua);
  (await client.getJson(path(mensah, `/entries/${id}`))).assertOk()
    .assertJsonPath("currency", "GHS").assertJsonPath("rate_currency", "USD").assertJsonPath("locked", false).assertJsonPath("lock_date", null)
    .assertJsonPath("totals.debit", 115000).assertJsonPath("totals.credit", 115000)
    .assertJsonPath("lines.0.account.name", "Ecobank USD account").assertJsonPath("lines.0.account.currency", "USD").assertJsonPath("lines.0.debit", 10000).assertJsonPath("lines.0.base_debit", 115000)
    .assertJsonPath("lines.1.base_credit", 115000).assertJsonPath("entry.reference", "JE-0001");
  (await client.getJson(path(mensah, "/entries/999999"))).assertNotFound();
});

test("what the form starts from: today, the next reference, the day the books start, the lock date, the last rate for each other currency", async () => {
  const { mensah, people } = await world();
  const dollars = await account(mensah, "1030");
  const sales = await account(mensah, "4000");

  await signIn(people.Efua);
  (await client.getJson(path(mensah, "/entries/setup"))).assertOk()
    .assertJsonPath("currency", "GHS").assertJsonPath("today", "2026-11-02").assertJsonPath("reference", "JE-0001").assertJsonPath("books_start", null).assertJsonPath("lock_date", null).assertJsonPath("rates", {});

  await signIn(people.Ama);
  (await client.postJson(path(mensah, "/entries"), await sale(mensah, { lines: [line(dollars.id, 10000), line(sales.id, 0, 115000)], rate: 11.5 }))).assertCreated();
  (await client.getJson(path(mensah, "/entries/setup"))).assertJsonPath("reference", "JE-0002").assertJsonPath("rates", { USD: 11.5 });
});

test("the books' settings: the prefixes and next numbers, the next one following what's recorded, or held where it's set (S8)", async () => {
  const { mensah, people } = await world();

  await signIn(people.Kofi);
  (await client.getJson(path(mensah, "/books"))).assertOk()
    .assertJsonPath("reference_prefix", "JE-").assertJsonPath("next_reference", 1).assertJsonPath("invoice_prefix", "INV-").assertJsonPath("next_invoice", 1)
    .assertJsonPath("credit_note_prefix", "CN-").assertJsonPath("next_credit_note", 1).assertJsonPath("lock_date", null).assertJsonPath("books_start", null);
  (await client.postJson(path(mensah, "/entries"), await sale(mensah, { reference: "JE-0041" }))).assertCreated();
  (await client.getJson(path(mensah, "/books"))).assertJsonPath("next_reference", 42);

  const settings = { reference_prefix: "GJ-", next_reference: 7, invoice_prefix: "SI-", next_invoice: 13, credit_note_prefix: "CR-", next_credit_note: 3, lock_date: null };

  (await client.patchJson(path(mensah, "/books"), { ...settings, reference_prefix: " GJ- " })).assertOk().assertJsonPath("reference_prefix", "GJ-").assertJsonPath("next_reference", 7).assertJsonPath("next_invoice", 13);
  (await client.postJson(path(mensah, "/entries"), await sale(mensah, { reference: "GJ-0009" }))).assertCreated();
  (await client.getJson(path(mensah, "/books"))).assertJsonPath("next_reference", 10);
  (await client.getJson(path(mensah, "/entries/setup"))).assertJsonPath("reference", "GJ-0010");
});

test("…refused in the stub's words, each on its field: a prefix, a number, a prefix of its own, a number already an entry's, a lock date after today", async () => {
  const { mensah, people } = await world();
  const settings = { reference_prefix: "JE-", next_reference: 5, invoice_prefix: "INV-", next_invoice: 1, credit_note_prefix: "CN-", next_credit_note: 1, lock_date: null };

  await signIn(people.Ama);
  (await client.postJson(path(mensah, "/entries"), await sale(mensah, { reference: "JE-0007" }))).assertCreated();

  const refused = async (change: object, errors: Record<string, string>) =>
    (await client.patchJson(path(mensah, "/books"), { ...settings, ...change })).assertUnprocessable().assertJsonValidationErrors(errors);

  await refused({ reference_prefix: "J E" }, { reference_prefix: "Use 1 to 8 letters, digits or dashes." });
  await refused({ reference_prefix: "TOOLONGPREFIX" }, { reference_prefix: "Use 1 to 8 letters, digits or dashes." });
  await refused({ next_reference: 0 }, { next_reference: "Enter a whole number from 1." });
  await refused({ next_reference: 1.5 }, { next_reference: "Enter a whole number from 1." });
  await refused({ next_reference: 7 }, { next_reference: "JE-0007 is already an entry's reference." });
  await refused({ invoice_prefix: "je-" }, { invoice_prefix: "Use a prefix of its own, not journal entries'." });
  await refused({ invoice_prefix: "I V" }, { invoice_prefix: "Use 1 to 8 letters, digits or dashes." });
  await refused({ credit_note_prefix: "INV-" }, { credit_note_prefix: "Use a prefix of its own, not journal entries' or invoices'." });
  await refused({ next_invoice: 0 }, { next_invoice: "Enter a whole number from 1." });
  await refused({ next_credit_note: 1.5 }, { next_credit_note: "Enter a whole number from 1." });
  await refused({ lock_date: "2026-11-03" }, { lock_date: "Choose a day that isn't after today." });
  await refused({ lock_date: "nope" }, { lock_date: "Choose a day that isn't after today." });
  (await client.patchJson(path(mensah, "/books"), { ...settings, lock_date: "2026-11-02" })).assertOk();
});

test("the books' settings are for the owner and admins; an accountant or viewer: 403; a stranger: 404", async () => {
  const { mensah, people } = await world();
  const settings = { reference_prefix: "JE-", next_reference: 5, invoice_prefix: "INV-", next_invoice: 1, credit_note_prefix: "CN-", next_credit_note: 1, lock_date: null };

  for(const name of ["Abena", "Efua"] as const) {
    await signIn(people[name]);
    (await client.getJson(path(mensah, "/books"))).assertForbidden().assertJsonPath("message", "Only the organisation's owner or an admin can do this.");
    (await client.patchJson(path(mensah, "/books"), settings)).assertForbidden();
  }

  await signIn(people.Esi);
  (await client.getJson(path(mensah, "/books"))).assertNotFound();
});

test("the books start with the opening balances' day (T9): entries can't be dated before it, but the opening entry may be", async () => {
  const { mensah, people } = await world();

  await signIn(people.Ama);
  await Entry.create({ organisation_id: mensah.id, date: "2026-01-01", reference: "JE-0000", description: "Opening balances", is_opening: true });
  (await client.getJson(path(mensah, "/books"))).assertJsonPath("books_start", "2026-01-01");
  (await client.getJson(path(mensah, "/entries/setup"))).assertJsonPath("books_start", "2026-01-01");
  (await client.postJson(path(mensah, "/entries"), await sale(mensah, { date: "2025-12-31" })))
    .assertUnprocessable().assertJsonValidationErrors({ date: "Entries can't be dated before your books start (2026-01-01)." });
  (await client.postJson(path(mensah, "/entries"), await sale(mensah, { date: "2026-01-01" }))).assertCreated();
});

test("one account's entries (T8): newest first, its debits and credits in its own currency, the balance after each, by day range, in pages", async () => {
  const { mensah, people } = await world();
  const cash = await account(mensah, "1000");
  const sales = await account(mensah, "4000");
  const rent = await account(mensah, "6000");

  await signIn(people.Efua);
  await signIn(people.Ama);
  (await client.postJson(path(mensah, "/entries"), await sale(mensah, { reference: "JE-0001", date: "2026-10-01", lines: [line(cash.id, 5000), line(sales.id, 0, 5000)] }))).assertCreated();
  (await client.postJson(path(mensah, "/entries"), await sale(mensah, { reference: "JE-0002", date: "2026-10-02", description: "Rent", lines: [line(rent.id, 1200), line(cash.id, 0, 1200)] }))).assertCreated();
  // Two lines on the cash account in one entry are one row.
  (await client.postJson(path(mensah, "/entries"), await sale(mensah, { reference: "JE-0003", date: "2026-10-03", description: "Split", lines: [line(cash.id, 300), line(cash.id, 200), line(sales.id, 0, 500)] }))).assertCreated();

  await signIn(people.Efua);

  const response = await client.getJson(path(mensah, `/accounts/${cash.id}/entries`));

  response.assertOk().assertJsonPath("currency", "GHS").assertJsonPath("total", 3).assertJsonPath("recorded", 3).assertJsonPath("page", 1);
  assert.deepEqual((response.json("rows") as { reference: string; debit: number; credit: number; balance: number }[]).map((row) => [row.reference, row.debit, row.credit, row.balance]), [
    ["JE-0003", 500, 0, 4300],
    ["JE-0002", 0, 1200, 3800],
    ["JE-0001", 5000, 0, 5000],
  ]);
  (await client.getJson(path(mensah, `/accounts/${cash.id}/entries?from=2026-10-02&to=2026-10-02`))).assertJsonPath("total", 1).assertJsonPath("recorded", 3).assertJsonPath("rows.0.balance", 3800);
  // A credit account's balance is credits minus debits.
  (await client.getJson(path(mensah, `/accounts/${sales.id}/entries`))).assertJsonPath("rows.0.balance", 5500).assertJsonPath("rows.0.credit", 500);
  (await client.getJson(path(mensah, "/accounts/999999/entries"))).assertNotFound();
});

test("another organisation's entries and accounts are a 404 on each call, and untouched", async () => {
  const { mensah, bakery, people } = await world();

  await signIn(people.Esi);

  const theirs = (await client.postJson(path(bakery, "/entries"), await sale(bakery))).json("id");
  const bakeryCash = await account(bakery, "1000");
  const mensahCash = await account(mensah, "1000");

  await signIn(people.Ama);
  (await client.getJson(path(mensah, `/entries/${theirs}`))).assertNotFound();
  (await client.patchJson(path(mensah, `/entries/${theirs}`), await sale(mensah))).assertNotFound();
  (await client.deleteJson(path(mensah, `/entries/${theirs}`))).assertNotFound();
  (await client.getJson(path(mensah, `/accounts/${bakeryCash.id}/entries`))).assertNotFound();
  // A line can't name another organisation's account either.
  (await client.postJson(path(mensah, "/entries"), await sale(mensah, { lines: [line(bakeryCash.id, 100), line(mensahCash.id, 0, 100)] })))
    .assertUnprocessable().assertJsonValidationErrors({ lines: "Choose an account for each line." });
  assert.equal(await Entry.where("organisation_id", mensah.id).exists(), false);
  assert.equal(await Entry.where("organisation_id", bakery.id).count(), 1);
});
