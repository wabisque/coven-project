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

// The opening balances (T9): GET, PUT /api/organisations/{organisation}/opening-balances — one entry, dated the day the
// books start, with the difference on Opening balance equity. Each test rolled back.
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

async function world() {
  const mensah = await OrganisationFactory.new().create({ name: "Mensah & Sons Trading" });
  const bakery = await OrganisationFactory.new().create({ name: "Esi's Bakery" });
  const person = (name: string, organisation: Organisation) =>
    UserFactory.new().create({ name, email: `${name.toLowerCase()}@mensah.test`, current_organisation_id: organisation.id });
  const people = { Ama: await person("Ama", mensah), Abena: await person("Abena", mensah), Efua: await person("Efua", mensah), Esi: await person("Esi", bakery) };

  await mensah.related("members").attach(people.Ama, { role: "owner" });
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

const path = (organisation: Organisation, rest = "") => `/api/organisations/${organisation.id}/opening-balances${rest}`;
const account = (organisation: Organisation, code: string) => Account.where("organisation_id", organisation.id).where("code", code).firstOrFail();
const contact = (organisation: Organisation, name: string) => Contact.where("organisation_id", organisation.id).where("name", name).firstOrFail();
const amount = (accountId: number, value: number, parties: object[] = []) => ({ account_id: accountId, amount: value, parties });

test("before any: this year's first day, the balance-sheet accounts — not Opening balance equity, not an archived one — each at nothing, the rates", async () => {
  const { mensah, people } = await world();

  await signIn(people.Efua);

  const response = await client.getJson(path(mensah));
  const accounts = response.json("accounts") as { code: string; type: string; amount: number; party: boolean; parties: unknown[] }[];

  response.assertOk().assertJsonPath("currency", "GHS").assertJsonPath("books_start", "2026-01-01").assertJsonPath("entry_id", null).assertJsonPath("earliest_entry", null).assertJsonPath("lock_date", null);
  assert.ok(accounts.every((one) => one.type != "income" && one.type != "expense" && one.amount === 0));
  assert.equal(accounts.some((one) => one.code == "3900" || one.code == "1520"), false);
  assert.equal(accounts.find((one) => one.code == "1100")?.party, true);
  assert.equal(accounts.find((one) => one.code == "1000")?.party, false);
});

test("saving: one entry on the day, an asset as a debit, a liability as a credit, the difference on Opening balance equity", async () => {
  const { mensah, people } = await world();
  const cash = await account(mensah, "1000");
  const loan = await account(mensah, "2500");
  const equity = await account(mensah, "3900");

  await signIn(people.Abena);

  const response = await client.putJson(path(mensah), { date: "2026-01-01", amounts: [amount(cash.id, 100000), amount(loan.id, 30000)], rates: {} });

  response.assertOk().assertJsonPath("opening", true).assertJsonPath("description", "Opening balances").assertJsonPath("date", "2026-01-01").assertJsonPath("reference", "JE-0001");
  assert.deepEqual((response.json("lines") as { account_id: number; debit: number; credit: number; memo: string }[]).map((one) => [one.account_id, one.debit, one.credit, one.memo]), [
    [cash.id, 100000, 0, ""],
    [loan.id, 0, 30000, ""],
    [equity.id, 0, 70000, "The difference"],
  ]);
  assert.equal(await Entry.where("organisation_id", mensah.id).where("is_opening", 1).count(), 1);

  const read = await client.getJson(path(mensah));

  read.assertJsonPath("books_start", "2026-01-01").assertJsonPath("entry_id", response.json("id"));
  assert.equal((read.json("accounts") as { code: string; amount: number }[]).find((one) => one.code == "1000")?.amount, 100000);
  assert.equal((read.json("accounts") as { code: string; amount: number }[]).find((one) => one.code == "2500")?.amount, 30000);
  (await client.getJson(path(mensah).replace("opening-balances", "books"))).assertForbidden();
});

test("saving again replaces it, in place: the same entry and reference, who changed it kept; balances of nothing remove it", async () => {
  const { mensah, people } = await world();
  const cash = await account(mensah, "1000");

  await signIn(people.Ama);

  const first = await client.putJson(path(mensah), { date: "2026-01-01", amounts: [amount(cash.id, 100000)], rates: {} });

  await signIn(people.Abena);

  const second = await client.putJson(path(mensah), { date: "2026-01-05", amounts: [amount(cash.id, 90000)], rates: {} });

  second.assertOk().assertJsonPath("id", first.json("id")).assertJsonPath("reference", "JE-0001").assertJsonPath("date", "2026-01-05").assertJsonPath("recorded_by", "Ama").assertJsonPath("changed_by", "Abena");
  assert.equal(await EntryLine.where("entry_id", Number(first.json("id"))).count(), 2);
  (await client.putJson(path(mensah), { date: "2026-01-05", amounts: [amount(cash.id, 0)], rates: {} })).assertNoContent();
  assert.equal(await Entry.where("organisation_id", mensah.id).exists(), false);
  (await client.putJson(path(mensah), { date: "2026-01-05", amounts: [], rates: {} })).assertNoContent();
});

test("the books start there: entries can't be dated before the opening day, and the books' start says so", async () => {
  const { mensah, people } = await world();
  const cash = await account(mensah, "1000");

  await signIn(people.Ama);
  await client.putJson(path(mensah), { date: "2026-03-01", amounts: [amount(cash.id, 100000)], rates: {} });
  (await client.getJson(path(mensah).replace("opening-balances", "books"))).assertJsonPath("books_start", "2026-03-01");
  (await client.postJson(path(mensah).replace("opening-balances", "entries"), { date: "2026-02-28", reference: "JE-0009", description: "Early", rate: null, lines: [{ account_id: cash.id, debit: 100, credit: 0 }, { account_id: (await account(mensah, "4000")).id, debit: 0, credit: 100 }] }))
    .assertUnprocessable().assertJsonValidationErrors({ date: "Entries can't be dated before your books start (2026-03-01)." });
});

test("the books can't start after the first entry; nor before the lock date; nor be changed once locked", async () => {
  const { mensah, people } = await world();
  const cash = await account(mensah, "1000");
  const sales = await account(mensah, "4000");

  await signIn(people.Ama);
  (await client.postJson(path(mensah).replace("opening-balances", "entries"), { date: "2026-02-10", reference: "JE-0009", description: "First", rate: null, lines: [{ account_id: cash.id, debit: 100, credit: 0 }, { account_id: sales.id, debit: 0, credit: 100 }] })).assertCreated();
  (await client.getJson(path(mensah))).assertJsonPath("earliest_entry", "2026-02-10");
  (await client.putJson(path(mensah), { date: "2026-02-11", amounts: [amount(cash.id, 5000)], rates: {} }))
    .assertUnprocessable().assertJsonValidationErrors({ date: "Your first entry is dated 2026-02-10, so the books can't start after that." });
  (await client.putJson(path(mensah), { date: "2026-01-15", amounts: [amount(cash.id, 5000)], rates: {} })).assertOk();

  await mensah.update({ lock_date: "2026-01-31" });
  (await client.putJson(path(mensah), { date: "2026-01-20", amounts: [amount(cash.id, 6000)], rates: {} }))
    .assertUnprocessable().assertJsonPath("message", "The books are locked up to 2026-01-31, so the opening balances can't be changed.");
  await mensah.update({ lock_date: null });
  await Entry.where("organisation_id", mensah.id).where("is_opening", 1).delete();
  await mensah.update({ lock_date: "2026-01-31" });
  (await client.putJson(path(mensah), { date: "2026-01-15", amounts: [amount(cash.id, 5000)], rates: {} }))
    .assertUnprocessable().assertJsonValidationErrors({ date: "The books are locked up to 2026-01-31: choose a later day." });
});

test("refused in the stub's words: a day that isn't one, an income account, an account that isn't theirs, a fractional balance", async () => {
  const { mensah, bakery, people } = await world();
  const cash = await account(mensah, "1000");
  const sales = await account(mensah, "4000");
  const equity = await account(mensah, "3900");
  const theirs = await account(bakery, "1000");

  await signIn(people.Ama);

  const refused = async (body: object, errors: Record<string, string>) =>
    (await client.putJson(path(mensah), { date: "2026-01-01", amounts: [amount(cash.id, 100)], rates: {}, ...body })).assertUnprocessable().assertJsonValidationErrors(errors);

  await refused({ date: "soon" }, { date: "Enter the day your books start." });
  await refused({ amounts: [amount(sales.id, 100)] }, { amounts: "Opening balances are for balance-sheet accounts." });
  await refused({ amounts: [amount(equity.id, 100)] }, { amounts: "Opening balances are for balance-sheet accounts." });
  await refused({ amounts: [amount(theirs.id, 100)] }, { amounts: "Opening balances are for balance-sheet accounts." });
  await refused({ amounts: [amount(cash.id, 100.5)] }, { amounts: "Enter each balance like 1,250.50." });
  assert.equal(await Entry.where("organisation_id", mensah.id).exists(), false);
});

test("a negative balance goes the other way; a balance that already balances leaves no difference line", async () => {
  const { mensah, people } = await world();
  const cash = await account(mensah, "1000");
  const loan = await account(mensah, "2500");

  await signIn(people.Ama);

  const overdrawn = await client.putJson(path(mensah), { date: "2026-01-01", amounts: [amount(cash.id, -2000)], rates: {} });

  assert.deepEqual((overdrawn.json("lines") as { debit: number; credit: number; memo: string }[]).map((one) => [one.debit, one.credit, one.memo]), [[0, 2000, ""], [2000, 0, "The difference"]]);

  const even = await client.putJson(path(mensah), { date: "2026-01-01", amounts: [amount(cash.id, 5000), amount(loan.id, 5000)], rates: {} });

  assert.equal((even.json("lines") as unknown[]).length, 2);
});

test("another currency: the rate is needed, one other currency at most, and each balance is worth its rate", async () => {
  const { mensah, people } = await world();
  const cash = await account(mensah, "1000");
  const dollars = await account(mensah, "1030");

  await signIn(people.Ama);
  await client.postJson(path(mensah).replace("opening-balances", "accounts"), { type: "asset", sub_type: "Cash and bank", name: "Pounds", code: "1040", currency: "GBP", description: "", cash_flow: null });

  const pounds = await account(mensah, "1040");

  (await client.putJson(path(mensah), { date: "2026-01-01", amounts: [amount(dollars.id, 10000)], rates: {} }))
    .assertUnprocessable().assertJsonValidationErrors({ rate: "Enter the rate for USD." });
  (await client.putJson(path(mensah), { date: "2026-01-01", amounts: [amount(dollars.id, 10000), amount(pounds.id, 10000)], rates: { USD: 11.5, GBP: 14 } }))
    .assertUnprocessable().assertJsonValidationErrors({ amounts: "Opening balances can be in one other currency at most." });

  const saved = await client.putJson(path(mensah), { date: "2026-01-01", amounts: [amount(cash.id, 50000), amount(dollars.id, 10000)], rates: { USD: 11.5 } });

  saved.assertOk().assertJsonPath("rate", 11.5);
  assert.deepEqual((saved.json("lines") as { debit: number; credit: number }[]).map((one) => [one.debit, one.credit]), [[50000, 0], [10000, 0], [0, 165000]]);
  assert.equal(((await client.getJson(path(mensah))).json("rates") as Record<string, number>).USD, 11.5);
});

test("Receivables and Payables are split by contact (K6): each a contact of the right kind, an amount, a due date, adding up", async () => {
  const { mensah, people } = await world();
  const receivable = await account(mensah, "1100");
  const kumasi = await contact(mensah, "Kumasi Traders");
  const accra = await contact(mensah, "Accra Wholesale");
  const tema = await contact(mensah, "Tema Supplies");
  const split = (parties: object[], total = 3000) => ({ date: "2026-01-01", amounts: [amount(receivable.id, total, parties)], rates: {} });
  const party = (contactId: number, value: number, due = "2026-02-01") => ({ contact_id: contactId, amount: value, due_date: due });

  await signIn(people.Ama);
  (await client.putJson(path(mensah), split([]))).assertUnprocessable().assertJsonValidationErrors({ amounts: "Split Accounts receivable's balance by who owes it." });
  (await client.putJson(path(mensah), split([party(tema.id, 3000)]))).assertUnprocessable().assertJsonValidationErrors({ amounts: "Choose a customer for each of Accounts receivable's amounts." });
  (await client.putJson(path(mensah), split([party(kumasi.id, 0), party(accra.id, 3000)]))).assertUnprocessable().assertJsonValidationErrors({ amounts: "Enter each of Accounts receivable's amounts like 1,250.50." });
  (await client.putJson(path(mensah), split([party(kumasi.id, 3000, "")]))).assertUnprocessable().assertJsonValidationErrors({ amounts: "Enter when each of Accounts receivable's amounts is due." });
  (await client.putJson(path(mensah), split([party(kumasi.id, 1000), party(accra.id, 1000)]))).assertUnprocessable().assertJsonValidationErrors({ amounts: "Accounts receivable's amounts don't add up to its balance." });

  const saved = await client.putJson(path(mensah), split([party(kumasi.id, 1000, "2026-02-14"), party(accra.id, 2000)]));

  saved.assertOk();
  assert.deepEqual((saved.json("lines") as { contact_id: number | null; debit: number; due_date: string | null }[]).slice(0, 2).map((one) => [one.contact_id, one.debit, one.due_date]), [[kumasi.id, 1000, "2026-02-14"], [accra.id, 2000, "2026-02-01"]]);

  const read = (await client.getJson(path(mensah))).json("accounts") as { code: string; amount: number; parties: { contact_id: number; amount: number; due_date: string }[] }[];

  assert.deepEqual(read.find((one) => one.code == "1100")?.parties, [{ contact_id: kumasi.id, amount: 1000, due_date: "2026-02-14" }, { contact_id: accra.id, amount: 2000, due_date: "2026-02-01" }]);
  assert.equal(read.find((one) => one.code == "1100")?.amount, 3000);
});

test("a viewer: 403 in the stub's words, before what's wrong; a stranger: 404; no one: 401; everyone in it reads", async () => {
  const { mensah, people } = await world();

  (await client.getJson(path(mensah))).assertUnauthorised();
  await signIn(people.Efua);
  (await client.getJson(path(mensah))).assertOk();
  (await client.putJson(path(mensah), { date: "soon", amounts: [] })).assertForbidden().assertJsonPath("message", VIEWER);
  await signIn(people.Esi);
  (await client.getJson(path(mensah))).assertNotFound();
  (await client.putJson(path(mensah), { date: "2026-01-01", amounts: [] })).assertNotFound();
});
