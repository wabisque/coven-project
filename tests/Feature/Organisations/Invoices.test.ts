import assert from "node:assert/strict";
import { after, afterEach, beforeEach, test } from "node:test";
import { createTestClient, useDatabase } from "@hex-js/testing";
import Account from "#app/Models/Account";
import Entry from "#app/Models/Entry";
import EntryLine from "#app/Models/EntryLine";
import Today from "#app/Support/Today";
import { createApp } from "#bootstrap/app";
import { account, contact, invoiceInput, line, path, record, signer, taxRate, world } from "#tests/support/books";

// An organisation's invoices (I1–I11): GET, POST /api/organisations/{organisation}/invoices, GET, PATCH, DELETE …/{invoice},
// POST …/issue, …/void, …/sent and DELETE …/sent. Everyone in it reads; those who record change; another organisation's ids
// are a 404 on each. Each test rolled back; today is the 2nd of November 2026.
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

const VIEWER = "Viewers can't change the books. The owner or an admin can give you another role.";

// The lines of an entry as the books keep them: [account's code, debit, credit], in order.
async function postings(entryId: number) {
  const lines = await EntryLine.where("entry_id", entryId).orderBy("id").get();
  const accounts = new Map((await Account.query().get()).all().map((one) => [one.id, one.code] as const));

  return lines.all().map((one) => [accounts.get(one.account_id), one.debit, one.credit]);
}

async function draft(organisation: Parameters<typeof invoiceInput>[0], more: object = {}) {
  const response = await client.postJson(path(organisation, "/invoices"), await invoiceInput(organisation, more));

  response.assertCreated();

  return Number(response.json("id"));
}

test("a draft: not in the books, no number, what it adds up to with its tax", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Abena);

  const response = await client.postJson(path(mensah, "/invoices"), await invoiceInput(mensah));

  response.assertCreated().assertJsonPath("status", "draft").assertJsonPath("number", null).assertJsonPath("entry_id", null).assertJsonPath("kind", "invoice")
    .assertJsonPath("contact_name", "Accra Wholesale").assertJsonPath("net", 10000).assertJsonPath("total", 12000).assertJsonPath("owed", 0).assertJsonPath("created_by", "Abena");
  assert.deepEqual(response.json("taxes"), [{ tax_rate_id: (await taxRate(mensah, "VAT 20%")).id, name: "VAT 20%", amount: 2000 }]);
  assert.equal(await Entry.where("organisation_id", mensah.id).exists(), false);
  (await client.getJson(path(mensah, `/invoices/${response.json("id")}`))).assertOk().assertJsonPath("lines.0.quantity", 2);
});

test("prices that include tax are worked back: the tax out of the amount, the amount before it, rounded to the minor unit", async () => {
  const { mensah, people } = await world();
  const sales = await account(mensah, "4000");
  const vat = (await taxRate(mensah, "VAT 20%")).id;

  await who.signIn(people.Ama);

  const response = await client.postJson(path(mensah, "/invoices"), await invoiceInput(mensah, { prices_include_tax: true, lines: [{ description: "Goods", account_id: sales.id, quantity: 3, price: 1999, tax_rate_id: vat }] }));

  // 3 × 19.99 = 59.97, of which 20% VAT is 9.995, so 49.98 before it and 9.99 the tax.
  response.assertCreated().assertJsonPath("net", 4998).assertJsonPath("total", 5997);
  assert.equal((response.json("taxes") as { amount: number }[])[0]?.amount, 999);
});

test("each refusal, in the stub's words, on the field it's about", async () => {
  const { mensah, people } = await world();
  const sales = await account(mensah, "4000");
  const rent = await account(mensah, "6000");
  const van = await account(mensah, "1520");
  const vat = (await taxRate(mensah, "VAT 20%")).id;
  const one = (more: object) => ({ description: "Goods", account_id: sales.id, quantity: 1, price: 1000, tax_rate_id: vat, ...more });
  const refused = async (more: object, errors: Record<string, string>) =>
    (await client.postJson(path(mensah, "/invoices"), await invoiceInput(mensah, more))).assertUnprocessable().assertJsonValidationErrors(errors);

  await who.signIn(people.Ama);
  await refused({ contact_id: null }, { contact_id: "Choose a customer." });
  await refused({ contact_id: (await contact(mensah, "Tema Supplies")).id }, { contact_id: "Choose a customer." });
  await refused({ date: "soon" }, { date: "Enter the invoice's date." });
  await refused({ due_date: "2026-09-30" }, { due_date: "Enter a due date on or after the invoice's date." });
  await refused({ due_date: "" }, { due_date: "Enter a due date on or after the invoice's date." });
  await refused({ lines: [] }, { lines: "An invoice needs a line." });
  await refused({ lines: [one({ description: "  " })] }, { lines: "describe what it's for." });
  await refused({ lines: [one({ account_id: rent.id })] }, { lines: "choose an income account." });
  await refused({ lines: [one({ account_id: van.id })] }, { lines: "choose an income account." });
  await refused({ lines: [one({ quantity: 0 })] }, { lines: "enter a quantity above 0, to at most three places." });
  await refused({ lines: [one({ quantity: 1.2345 })] }, { lines: "enter a quantity above 0, to at most three places." });
  await refused({ lines: [one({ price: -1 })] }, { lines: "enter a price of 0 or more." });
  await refused({ lines: [one({ price: 10.5 })] }, { lines: "enter a price of 0 or more." });
  await refused({ lines: [one({ tax_rate_id: 99999 })] }, { lines: "choose a tax rate." });
  await refused({ lines: [one({ price: 0 })] }, { lines: "The invoice adds up to nothing: give a line a price." });
  await refused({ lines: [one({}), one({ description: "" })] }, { lines: "Line 2: describe what it's for." });
});

test("an archived customer, account or rate can't be newly used; what a saved invoice already has stays", async () => {
  const { mensah, people } = await world();
  const accra = await contact(mensah, "Accra Wholesale");

  await who.signIn(people.Ama);

  const id = await draft(mensah);

  (await client.postJson(path(mensah, `/contacts/${accra.id}/archive`))).assertOk();
  (await client.postJson(path(mensah, "/invoices"), await invoiceInput(mensah))).assertUnprocessable().assertJsonValidationErrors({ contact_id: "Accra Wholesale is archived; restore them to invoice them." });
  (await client.patchJson(path(mensah, `/invoices/${id}`), await invoiceInput(mensah, { notes: "Thanks" }))).assertOk().assertJsonPath("notes", "Thanks");
});

test("issuing: the invoice is numbered from the books, its entry made — the customer owed, the sale, the VAT", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Abena);

  const id = await draft(mensah);
  const response = await client.postJson(path(mensah, `/invoices/${id}/issue`));

  response.assertOk().assertJsonPath("number", "INV-0001").assertJsonPath("status", "overdue").assertJsonPath("owed", 12000).assertJsonPath("issued_by", "Abena");

  const entry = await Entry.where("id", Number(response.json("entry_id"))).firstOrFail();

  assert.deepEqual([entry.reference, entry.description, entry.date, entry.source_type, entry.source_id], ["INV-0001", "Invoice to Accra Wholesale", "2026-10-01", "invoice", id]);
  assert.deepEqual(await postings(entry.id), [["1100", 12000, 0], ["4000", 0, 10000], ["2100", 0, 2000]]);

  const party = await EntryLine.where("entry_id", entry.id).orderBy("id").first();

  assert.deepEqual([party?.contact_id, party?.due_date, party?.memo], [(await contact(mensah, "Accra Wholesale")).id, "2026-10-31", "INV-0001"]);
  // The entry says what made it, and can't be changed in the journal.
  (await client.getJson(path(mensah, `/entries/${entry.id}`))).assertOk().assertJsonPath("entry.source", { kind: "invoice", id, number: "INV-0001" });
  (await client.deleteJson(path(mensah, `/entries/${entry.id}`))).assertUnprocessable();

  const second = await client.postJson(path(mensah, `/invoices/${await draft(mensah)}/issue`));

  second.assertOk().assertJsonPath("number", "INV-0002");
  (await client.postJson(path(mensah, `/invoices/${id}/issue`))).assertUnprocessable();
  await who.signIn(people.Ama);
  (await client.getJson(path(mensah, "/books"))).assertOk().assertJsonPath("next_invoice", 3);
});

test("a number the books' settings set is the next; it passes numbers an entry already has", async () => {
  const { mensah, people } = await world();
  const cash = await account(mensah, "1000");
  const sales = await account(mensah, "4000");

  await who.signIn(people.Ama);
  (await client.patchJson(path(mensah, "/books"), { reference_prefix: "JE-", next_reference: 1, invoice_prefix: "INV-", next_invoice: 7, credit_note_prefix: "CN-", next_credit_note: 1, lock_date: null })).assertOk();
  await record(client, mensah, [["2026-10-02", "Taken", [line(cash.id, 100), line(sales.id, 0, 100)], null]], 1);
  (await client.patchJson(path(mensah, `/entries/${(await Entry.where("organisation_id", mensah.id).firstOrFail()).id}`), { date: "2026-10-02", reference: "INV-0007", description: "Taken", rate: null, lines: [line(cash.id, 100), line(sales.id, 0, 100)] })).assertOk();

  (await client.postJson(path(mensah, `/invoices/${await draft(mensah)}/issue`))).assertOk().assertJsonPath("number", "INV-0008");
  (await client.getJson(path(mensah, "/books"))).assertJsonPath("next_invoice", 9);
  // An invoice's number the settings can't set the next to.
  (await client.patchJson(path(mensah, "/books"), { reference_prefix: "JE-", next_reference: 1, invoice_prefix: "INV-", next_invoice: 8, credit_note_prefix: "CN-", next_credit_note: 1, lock_date: null }))
    .assertUnprocessable().assertJsonValidationErrors({ next_invoice: "INV-0008 is already an invoice's number." });
});

test("changing a draft; changing one in the books rewrites its entry; not once something's paid on it", async () => {
  const { mensah, people } = await world();
  const sales = await account(mensah, "4000");
  const cash = await account(mensah, "1000");
  const accra = await contact(mensah, "Accra Wholesale");

  await who.signIn(people.Ama);

  const id = await draft(mensah);

  (await client.patchJson(path(mensah, `/invoices/${id}`), await invoiceInput(mensah, { lines: [{ description: "More goods", account_id: sales.id, quantity: 5, price: 1000, tax_rate_id: (await taxRate(mensah, "Zero-rated")).id }] })))
    .assertOk().assertJsonPath("total", 5000).assertJsonPath("number", null);

  const issued = await client.postJson(path(mensah, `/invoices/${id}/issue`));
  const entryId = Number(issued.json("entry_id"));

  (await client.patchJson(path(mensah, `/invoices/${id}`), await invoiceInput(mensah, { date: "2026-10-03", due_date: "2026-11-03" })))
    .assertOk().assertJsonPath("number", "INV-0001").assertJsonPath("changed_by", "Ama").assertJsonPath("entry_id", entryId).assertJsonPath("total", 12000);
  assert.deepEqual(await postings(entryId), [["1100", 12000, 0], ["4000", 0, 10000], ["2100", 0, 2000]]);
  assert.equal((await Entry.where("id", entryId).firstOrFail()).date, "2026-10-03");
  assert.equal(await Entry.where("organisation_id", mensah.id).count(), 1);

  // A payment settling it: the contact's, entered in the journal.
  await record(client, mensah, [["2026-10-20", "Paid", [line(cash.id, 4000), line((await account(mensah, "1100")).id, 0, 4000, { contact_id: accra.id })], null]]);

  const after = await client.getJson(path(mensah, `/invoices/${id}`));

  after.assertOk().assertJsonPath("owed", 8000).assertJsonPath("status", "part_paid");
  (await client.patchJson(path(mensah, `/invoices/${id}`), await invoiceInput(mensah))).assertUnprocessable();
  (await client.postJson(path(mensah, `/invoices/${id}/void`))).assertUnprocessable();
});

test("its status follows what's paid and when it's due", async () => {
  const { mensah, people } = await world();
  const cash = await account(mensah, "1000");
  const receivable = await account(mensah, "1100");
  const accra = await contact(mensah, "Accra Wholesale");

  await who.signIn(people.Ama);

  const id = await draft(mensah, { due_date: "2026-11-30" });

  (await client.getJson(path(mensah, `/invoices/${id}`))).assertJsonPath("status", "draft");
  (await client.postJson(path(mensah, `/invoices/${id}/issue`))).assertJsonPath("status", "issued").assertJsonPath("owed", 12000);
  await record(client, mensah, [["2026-10-10", "Part", [line(cash.id, 5000), line(receivable.id, 0, 5000, { contact_id: accra.id })], null]]);
  (await client.getJson(path(mensah, `/invoices/${id}`))).assertJsonPath("status", "part_paid").assertJsonPath("owed", 7000);
  await record(client, mensah, [["2026-10-11", "Rest", [line(cash.id, 7000), line(receivable.id, 0, 7000, { contact_id: accra.id })], null]], 2);
  (await client.getJson(path(mensah, `/invoices/${id}`))).assertJsonPath("status", "paid").assertJsonPath("owed", 0);
});

test("voiding takes its entry out of the books; it stays, marked void, and its number isn't used again", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);

  const id = await draft(mensah);
  const issued = await client.postJson(path(mensah, `/invoices/${id}/issue`));

  (await client.postJson(path(mensah, `/invoices/${id}/void`))).assertOk().assertJsonPath("status", "void").assertJsonPath("number", "INV-0001").assertJsonPath("entry_id", null).assertJsonPath("voided_by", "Ama").assertJsonPath("owed", 0);
  assert.equal(await Entry.where("id", Number(issued.json("entry_id"))).exists(), false);
  assert.equal(await EntryLine.where("organisation_id", mensah.id).exists(), false);
  (await client.postJson(path(mensah, `/invoices/${await draft(mensah)}/issue`))).assertJsonPath("number", "INV-0002");
  (await client.postJson(path(mensah, `/invoices/${id}/void`))).assertUnprocessable();
  (await client.postJson(path(mensah, `/invoices/${id}/issue`))).assertUnprocessable();
  (await client.deleteJson(path(mensah, `/invoices/${id}`))).assertUnprocessable();
});

test("a draft is deleted for good; one in the books stays", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);

  const id = await draft(mensah);
  const kept = await draft(mensah);

  await client.postJson(path(mensah, `/invoices/${kept}/issue`));
  (await client.deleteJson(path(mensah, `/invoices/${id}`))).assertNoContent();
  (await client.getJson(path(mensah, `/invoices/${id}`))).assertNotFound();
  (await client.deleteJson(path(mensah, `/invoices/${kept}`))).assertUnprocessable();
});

test("the lock date: an invoice can't be issued, changed or voided in the locked period", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);

  const id = await draft(mensah);
  const other = await draft(mensah, { date: "2026-10-05", due_date: "2026-11-05" });

  await client.postJson(path(mensah, `/invoices/${other}/issue`));
  await mensah.update({ lock_date: "2026-10-03" });
  (await client.postJson(path(mensah, `/invoices/${id}/issue`))).assertUnprocessable().assertJsonValidationErrors({ date: "The books are locked up to 2026-10-03: date it later to issue it." });
  (await client.patchJson(path(mensah, `/invoices/${other}`), await invoiceInput(mensah, { date: "2026-10-02", due_date: "2026-11-05" }))).assertUnprocessable().assertJsonValidationErrors({ date: "The books are locked up to 2026-10-03: date it later." });
  await mensah.update({ lock_date: "2026-10-05" });
  (await client.postJson(path(mensah, `/invoices/${other}/void`))).assertUnprocessable();
});

test("an invoice marked as sent, and not; it doesn't touch the books", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);

  const id = await draft(mensah);

  (await client.postJson(path(mensah, `/invoices/${id}/sent`))).assertUnprocessable();
  await client.postJson(path(mensah, `/invoices/${id}/issue`));
  (await client.postJson(path(mensah, `/invoices/${id}/sent`))).assertOk().assertJsonPath("sent_by", "Ama");
  (await client.postJson(path(mensah, `/invoices/${id}/sent`))).assertUnprocessable();
  (await client.deleteJson(path(mensah, `/invoices/${id}/sent`))).assertOk().assertJsonPath("sent_by", null).assertJsonPath("sent_at", null);
  (await client.deleteJson(path(mensah, `/invoices/${id}/sent`))).assertUnprocessable();
});

test("the list: tabs and their counts, a search, a day range, what's owed and what's overdue, a page", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);

  const overdue = await draft(mensah);
  const awaiting = await draft(mensah, { date: "2026-10-20", due_date: "2026-11-20" });
  const kumasi = await draft(mensah, { contact_id: (await contact(mensah, "Kumasi Traders")).id, date: "2026-09-01", due_date: "2026-09-15" });

  await draft(mensah, { date: "2026-10-25", due_date: "2026-11-25" });
  await client.postJson(path(mensah, `/invoices/${overdue}/issue`));
  await client.postJson(path(mensah, `/invoices/${awaiting}/issue`));
  await client.postJson(path(mensah, `/invoices/${kumasi}/issue`));
  await client.postJson(path(mensah, `/invoices/${kumasi}/void`));

  const response = await client.getJson(path(mensah, "/invoices"));

  response.assertOk().assertJsonPath("currency", "GHS").assertJsonPath("total", 4).assertJsonPath("recorded", 4).assertJsonPath("owed", 24000).assertJsonPath("overdue", 12000).assertJsonPath("today", "2026-11-02").assertJsonPath("page_size", 25);
  assert.deepEqual(response.json("counts"), { all: 4, draft: 1, awaiting: 1, overdue: 1, paid: 0, void: 1 });
  assert.deepEqual((response.json("rows") as { id: number }[]).map((row) => row.id), [(await client.getJson(path(mensah, "/invoices?show=draft"))).json("rows.0.id"), awaiting, overdue, kumasi]);
  assert.deepEqual(((await client.getJson(path(mensah, "/invoices?show=overdue"))).json("rows") as { id: number }[]).map((row) => row.id), [overdue]);
  assert.equal((await client.getJson(path(mensah, "/invoices?search=kumasi"))).json("total"), 1);
  assert.equal((await client.getJson(path(mensah, "/invoices?search=INV-0002"))).json("total"), 1);
  assert.equal((await client.getJson(path(mensah, "/invoices?from=2026-10-10&to=2026-10-31"))).json("total"), 2);
  (await client.getJson(path(mensah, "/invoices?page=9"))).assertJsonPath("page", 1);
  (await client.getJson(path(mensah, "/invoices?show=nothing"))).assertUnprocessable().assertJsonValidationErrors({ show: "Choose what to show from the list." });
});

test("a viewer reads and can't change; another organisation's invoice is a 404; signed out is refused", async () => {
  const { mensah, bakery, people } = await world();

  await who.signIn(people.Ama);

  const id = await draft(mensah);

  await who.signIn(people.Efua);
  (await client.getJson(path(mensah, "/invoices"))).assertOk();
  (await client.getJson(path(mensah, `/invoices/${id}`))).assertOk();
  (await client.postJson(path(mensah, "/invoices"), await invoiceInput(mensah))).assertForbidden().assertJsonPath("message", VIEWER);
  (await client.patchJson(path(mensah, `/invoices/${id}`), await invoiceInput(mensah))).assertForbidden();

  for(const [method, rest] of [["post", "/issue"], ["post", "/void"], ["post", "/sent"], ["delete", ""]] as const)
    (await (method == "post" ? client.postJson(path(mensah, `/invoices/${id}${rest}`)) : client.deleteJson(path(mensah, `/invoices/${id}${rest}`)))).assertForbidden();

  await who.signIn(people.Esi);
  (await client.getJson(path(bakery, `/invoices/${id}`))).assertNotFound();
  (await client.postJson(path(bakery, `/invoices/${id}/issue`))).assertNotFound();
  (await client.postJson("/api/logout")).assertNoContent();
  who.forget();
  (await client.getJson(path(mensah, "/invoices"))).assertUnauthorised();
});

test("an invoice makes its rate's percentage fixed and its account's type; its customer can only be archived", async () => {
  const { mensah, people } = await world();
  const vat = await taxRate(mensah, "VAT 20%");
  const sales = await account(mensah, "4000");
  const accra = await contact(mensah, "Accra Wholesale");

  await who.signIn(people.Ama);
  await draft(mensah);
  (await client.getJson(path(mensah, "/tax-rates"))).assertOk();
  assert.equal(await vat.usedOn(), 1);
  (await client.patchJson(path(mensah, `/tax-rates/${vat.id}`), { name: "VAT 20%", rate: 1500, account_id: vat.account_id, is_default: true })).assertUnprocessable().assertJsonValidationErrors({ rate: "Lines on invoices or bills use it, so its percentage stays: add a new rate instead." });
  (await client.deleteJson(path(mensah, `/accounts/${sales.id}`))).assertUnprocessable();
  (await client.deleteJson(path(mensah, `/contacts/${accra.id}`))).assertUnprocessable();
  (await client.getJson(path(mensah, "/accounts"))).assertOk();
  assert.equal(((await client.getJson(path(mensah, "/accounts"))).json("accounts") as { code: string; has_entries: boolean }[]).find((one) => one.code == "4000")?.has_entries, true);
});

test("who an invoice is from and to: the organisation's details and the contact's", async () => {
  const { mensah, bakery, people } = await world();
  const accra = await contact(mensah, "Accra Wholesale");

  await mensah.update({ address: "14 Liberation Road, Accra", tin: "C0001234567" });
  await who.signIn(people.Efua);

  const response = await client.getJson(path(mensah, `/contacts/${accra.id}/parties`));

  response.assertOk().assertJsonPath("currency", "GHS").assertJsonPath("from.name", "Mensah & Sons Trading").assertJsonPath("from.address", "14 Liberation Road, Accra").assertJsonPath("from.tin", "C0001234567")
    .assertJsonPath("to.name", "Accra Wholesale").assertJsonPath("to.tin", "C0004417721").assertJsonPath("to.vat_number", "");
  (await client.getJson(path(bakery, `/contacts/${accra.id}/parties`))).assertNotFound();
});
