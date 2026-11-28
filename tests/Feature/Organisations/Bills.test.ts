import assert from "node:assert/strict";
import { after, afterEach, beforeEach, test } from "node:test";
import { createTestClient, useDatabase } from "@hex-js/testing";
import Account from "#app/Models/Account";
import Entry from "#app/Models/Entry";
import EntryLine from "#app/Models/EntryLine";
import Today from "#app/Support/Today";
import { createApp } from "#bootstrap/app";
import { account, billInput, contact, line, path, record, signer, taxRate, world } from "#tests/support/books";

// An organisation's bills (I1–I11): GET, POST /api/organisations/{organisation}/bills, GET, PATCH, DELETE …/{bill}, POST
// …/enter and …/void. A bill has the supplier's own number from the start, and goes on Payables. Each test rolled back;
// today is the 2nd of November 2026.
const app = createApp();
const client = await createTestClient(app);
const who = signer(client);

useDatabase(app);
beforeEach(async () => {
  who.forget();
  Today.set("2026-11-02");
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
afterEach(() => Today.set(null));
after(() => client.close());

async function postings(entryId: number) {
  const lines = await EntryLine.where("entry_id", entryId).orderBy("id").get();
  const accounts = new Map((await Account.query().get()).all().map((one) => [one.id, one.code] as const));

  return lines.all().map((one) => [accounts.get(one.account_id), one.debit, one.credit]);
}

test("a draft bill has the supplier's number, nothing in the books; entering it puts what's bought, the VAT and what's owed there", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Abena);

  const made = await client.postJson(path(mensah, "/bills"), await billInput(mensah));

  made.assertCreated().assertJsonPath("kind", "bill").assertJsonPath("number", "TS-4301").assertJsonPath("status", "draft").assertJsonPath("contact_name", "Tema Supplies").assertJsonPath("total", 12000).assertJsonPath("entry_id", null);

  const entered = await client.postJson(path(mensah, `/bills/${made.json("id")}/enter`));

  entered.assertOk().assertJsonPath("number", "TS-4301").assertJsonPath("status", "overdue").assertJsonPath("owed", 12000).assertJsonPath("issued_by", "Abena");

  const entry = await Entry.where("id", Number(entered.json("entry_id"))).firstOrFail();

  assert.deepEqual([entry.reference, entry.description, entry.source_type], ["TS-4301", "Bill from Tema Supplies", "bill"]);
  // Inventory debited with what's bought, the VAT paid debited, Accounts payable credited with the total.
  assert.deepEqual(await postings(entry.id), [["2000", 0, 12000], ["1200", 10000, 0], ["2100", 2000, 0]]);
  assert.equal((await EntryLine.where("entry_id", entry.id).orderBy("id").first())?.due_date, "2026-10-31");
});

test("the supplier's number is needed, short, and theirs to use once; another supplier's, or an entry's, can't be used", async () => {
  const { mensah, people } = await world();
  const volta = await contact(mensah, "Volta Packaging");

  await who.signIn(people.Ama);
  (await client.postJson(path(mensah, "/bills"), await billInput(mensah, { number: "  " }))).assertUnprocessable().assertJsonValidationErrors({ number: "Enter the supplier's number for the bill." });
  (await client.postJson(path(mensah, "/bills"), await billInput(mensah, { number: "N".repeat(41) }))).assertUnprocessable().assertJsonValidationErrors({ number: "Keep the number to 40 characters." });
  (await client.postJson(path(mensah, "/bills"), await billInput(mensah))).assertCreated();
  (await client.postJson(path(mensah, "/bills"), await billInput(mensah, { number: "ts-4301" }))).assertUnprocessable().assertJsonValidationErrors({ number: "Tema Supplies' bill ts-4301 is already in." });
  // Another supplier may use the same number on a draft; entering it would take an entry's reference the first has.
  const other = await client.postJson(path(mensah, "/bills"), await billInput(mensah, { contact_id: volta.id }));

  other.assertCreated();
  (await client.postJson(path(mensah, `/bills/${(await client.getJson(path(mensah, "/bills?search=Tema"))).json("rows.0.id")}/enter`))).assertOk();
  (await client.postJson(path(mensah, `/bills/${other.json("id")}/enter`))).assertUnprocessable().assertJsonValidationErrors({ number: "TS-4301 is already another entry's reference." });
});

test("each refusal on a bill's lines and supplier, in the stub's words", async () => {
  const { mensah, people } = await world();
  const sales = await account(mensah, "4000");
  const bank = await account(mensah, "1010");
  const receivable = await account(mensah, "1100");
  const rent = await account(mensah, "6000");
  const vat = (await taxRate(mensah, "VAT 20%")).id;
  const one = (more: object) => ({ description: "Stock", account_id: rent.id, quantity: 1, price: 1000, tax_rate_id: vat, ...more });
  const refused = async (more: object, errors: Record<string, string>) =>
    (await client.postJson(path(mensah, "/bills"), await billInput(mensah, more))).assertUnprocessable().assertJsonValidationErrors(errors);

  await who.signIn(people.Ama);
  await refused({ contact_id: (await contact(mensah, "Accra Wholesale")).id }, { contact_id: "Choose a supplier." });
  await refused({ lines: [] }, { lines: "A bill needs a line." });
  await refused({ lines: [one({ account_id: sales.id })] }, { lines: "choose an expense or asset account." });
  await refused({ lines: [one({ account_id: bank.id })] }, { lines: "choose an expense or asset account." });
  await refused({ lines: [one({ account_id: receivable.id })] }, { lines: "choose an expense or asset account." });
  await refused({ due_date: "2026-09-01" }, { due_date: "Enter a due date on or after the bill's date." });
  await refused({ date: "never" }, { date: "Enter the bill's date." });
  (await client.postJson(path(mensah, "/bills"), await billInput(mensah, { lines: [one({}), one({ account_id: (await account(mensah, "1500")).id })] }))).assertCreated();
});

test("changing a bill in the books rewrites its entry under its new number; voiding takes it out", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);

  const made = await client.postJson(path(mensah, "/bills"), await billInput(mensah));
  const id = Number(made.json("id"));
  const entered = await client.postJson(path(mensah, `/bills/${id}/enter`));
  const entryId = Number(entered.json("entry_id"));

  (await client.patchJson(path(mensah, `/bills/${id}`), await billInput(mensah, { number: "TS-4302", date: "2026-10-05", due_date: "2026-11-05" })))
    .assertOk().assertJsonPath("number", "TS-4302").assertJsonPath("changed_by", "Ama").assertJsonPath("entry_id", entryId);
  assert.deepEqual([(await Entry.where("id", entryId).firstOrFail()).reference, (await Entry.where("id", entryId).firstOrFail()).date], ["TS-4302", "2026-10-05"]);
  (await client.postJson(path(mensah, `/bills/${id}/void`))).assertOk().assertJsonPath("status", "void").assertJsonPath("entry_id", null);
  assert.equal(await Entry.where("organisation_id", mensah.id).exists(), false);
  (await client.postJson(path(mensah, `/bills/${id}/enter`))).assertUnprocessable();
});

test("what's owed on a bill follows what's paid; the list counts them; a viewer reads; another organisation's is a 404", async () => {
  const { mensah, bakery, people } = await world();
  const cash = await account(mensah, "1000");
  const payable = await account(mensah, "2000");
  const tema = await contact(mensah, "Tema Supplies");

  await who.signIn(people.Ama);

  const id = Number((await client.postJson(path(mensah, "/bills"), await billInput(mensah, { due_date: "2026-11-30" }))).json("id"));

  await client.postJson(path(mensah, `/bills/${id}/enter`));
  await client.postJson(path(mensah, "/bills"), await billInput(mensah, { number: "TS-4400" }));
  await record(client, mensah, [["2026-10-10", "Paid Tema", [line(payable.id, 5000, 0, { contact_id: tema.id }), line(cash.id, 0, 5000)], null]]);

  const response = await client.getJson(path(mensah, "/bills"));

  response.assertOk().assertJsonPath("owed", 7000).assertJsonPath("overdue", 0).assertJsonPath("recorded", 2);
  assert.deepEqual(response.json("counts"), { all: 2, draft: 1, awaiting: 1, overdue: 0, paid: 0, void: 0 });
  (await client.getJson(path(mensah, `/bills/${id}`))).assertJsonPath("status", "part_paid").assertJsonPath("owed", 7000);
  (await client.getJson(path(mensah, `/invoices/${id}`))).assertNotFound();
  await who.signIn(people.Efua);
  (await client.getJson(path(mensah, "/bills"))).assertOk();
  (await client.postJson(path(mensah, "/bills"), await billInput(mensah, { number: "X" }))).assertForbidden();
  (await client.postJson(path(mensah, `/bills/${id}/void`))).assertForbidden();
  await who.signIn(people.Esi);
  (await client.getJson(path(bakery, `/bills/${id}`))).assertNotFound();
  (await client.deleteJson(path(bakery, `/bills/${id}`))).assertNotFound();
});
