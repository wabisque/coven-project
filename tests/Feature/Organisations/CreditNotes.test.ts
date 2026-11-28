import assert from "node:assert/strict";
import { after, afterEach, beforeEach, test } from "node:test";
import { createTestClient, useDatabase } from "@hex-js/testing";
import Account from "#app/Models/Account";
import Entry from "#app/Models/Entry";
import EntryLine from "#app/Models/EntryLine";
import Today from "#app/Support/Today";
import { createApp } from "#bootstrap/app";
import { account, contact, invoiceInput, issued, path, signer, taxRate, world } from "#tests/support/books";

// Credit notes (I1): POST /api/organisations/{organisation}/invoices/{invoice}/credit-notes and …/bills/{bill}/credit-notes,
// GET …/credit-notes, …/supplier-credit-notes, …/credit-notes/{creditNote}, POST …/credit-notes/{creditNote}/void. A credit
// note's entry reverses its document's for what it credits, and settles that document first. Each test rolled back; today is
// the 2nd of November 2026.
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

const credit = (more: object = {}) => ({ date: "2026-10-15", reason: "Returned", lines: [{ line: 0, quantity: 1 }], ...more });

test("a credit note on an invoice: numbered from the books, its entry the invoice's turned round for what it credits", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Abena);

  const id = await issued(client, mensah, "invoice");
  const response = await client.postJson(path(mensah, `/invoices/${id}/credit-notes`), credit());

  response.assertCreated().assertJsonPath("number", "CN-0001").assertJsonPath("kind", "invoice").assertJsonPath("invoice_number", "INV-0001").assertJsonPath("contact_name", "Accra Wholesale")
    .assertJsonPath("total", 6000).assertJsonPath("net", 5000).assertJsonPath("status", "issued").assertJsonPath("issued_by", "Abena").assertJsonPath("reason", "Returned");

  const entry = await Entry.where("id", Number(response.json("entry_id"))).firstOrFail();

  assert.deepEqual([entry.reference, entry.description, entry.date, entry.source_type, entry.source_id], ["CN-0001", "Credit note to Accra Wholesale", "2026-10-15", "credit", Number(response.json("id"))]);
  assert.deepEqual(await postings(entry.id), [["4000", 5000, 0], ["2100", 1000, 0], ["1100", 0, 6000]]);
  assert.equal((await EntryLine.where("entry_id", entry.id).orderBy("id").get()).all()[2]?.due_date, null);

  const invoice = await client.getJson(path(mensah, `/invoices/${id}`));

  invoice.assertOk().assertJsonPath("owed", 6000).assertJsonPath("credited", [1]);
  assert.deepEqual(invoice.json("credits"), [{ id: response.json("id"), number: "CN-0001", date: "2026-10-15", total: 6000 }]);
  (await client.getJson(path(mensah, `/entries/${entry.id}`))).assertOk().assertJsonPath("entry.source", { kind: "credit", id: response.json("id"), number: "CN-0001", invoice_id: id, invoice_number: "INV-0001", on: "invoice" });
  (await client.deleteJson(path(mensah, `/entries/${entry.id}`))).assertUnprocessable();
  await who.signIn(people.Ama);
  (await client.getJson(path(mensah, "/books"))).assertJsonPath("next_credit_note", 2);
});

test("crediting the rest makes the invoice credited; and what's credited can't be credited again", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);

  const id = await issued(client, mensah, "invoice");

  await client.postJson(path(mensah, `/invoices/${id}/credit-notes`), credit());
  (await client.postJson(path(mensah, `/invoices/${id}/credit-notes`), credit({ lines: [{ line: 0, quantity: 2 }] }))).assertUnprocessable().assertJsonValidationErrors({ lines: "only 1 left to credit." });
  (await client.postJson(path(mensah, `/invoices/${id}/credit-notes`), credit())).assertCreated().assertJsonPath("number", "CN-0002");
  (await client.getJson(path(mensah, `/invoices/${id}`))).assertJsonPath("owed", 0).assertJsonPath("status", "credited").assertJsonPath("credited", [2]);
  (await client.postJson(path(mensah, `/invoices/${id}/credit-notes`), credit())).assertUnprocessable().assertJsonValidationErrors({ lines: "it's all credited already." });
});

test("each refusal, in the stub's words", async () => {
  const { mensah, people } = await world();
  const sales = await account(mensah, "4000");
  const vat = (await taxRate(mensah, "VAT 20%")).id;

  await who.signIn(people.Ama);

  const id = await issued(client, mensah, "invoice", { lines: [{ description: "Goods", account_id: sales.id, quantity: 3, price: 1000, tax_rate_id: vat }, { description: "Free", account_id: sales.id, quantity: 1, price: 0, tax_rate_id: vat }] });
  const refused = async (more: object, errors: Record<string, string>) => (await client.postJson(path(mensah, `/invoices/${id}/credit-notes`), credit(more))).assertUnprocessable().assertJsonValidationErrors(errors);

  await refused({ date: "soon" }, { date: "Enter the credit note's date." });
  await refused({ date: "2026-09-30" }, { date: "A credit note can't be dated before its invoice." });
  await refused({ reason: "  " }, { reason: "Say why it's credited." });
  await refused({ reason: "R".repeat(201) }, { reason: "Keep the reason to 200 characters." });
  await refused({ lines: [] }, { lines: "Credit at least one line." });
  await refused({ lines: [{ line: 0, quantity: 0 }] }, { lines: "Credit at least one line." });
  await refused({ lines: [{ line: 5, quantity: 1 }] }, { lines: "Credit the invoice's own lines." });
  await refused({ lines: [{ line: 0, quantity: 1.2345 }] }, { lines: "Line 1: enter a quantity of 0 or more, to at most three places." });
  await refused({ lines: [{ line: 0, quantity: 4 }] }, { lines: "Line 1: only 3 left to credit." });
  await refused({ lines: [{ line: 1, quantity: 1 }] }, { lines: "The credit adds up to nothing: credit a line with a price." });
  await mensah.update({ lock_date: "2026-10-20" });
  await refused({ date: "2026-10-20" }, { date: "The books are locked up to 2026-10-20: date it later." });
  await mensah.update({ lock_date: null });

  const draft = await client.postJson(path(mensah, "/invoices"), await invoiceInput(mensah));

  (await client.postJson(path(mensah, `/invoices/${draft.json("id")}/credit-notes`), credit())).assertUnprocessable().assertJsonPath("message", "Issue the invoice before crediting it.");
  await client.postJson(path(mensah, `/invoices/${id}/void`));
  (await client.postJson(path(mensah, `/invoices/${id}/credit-notes`), credit())).assertUnprocessable().assertJsonPath("message", "INV-0001 is void, so there's nothing to credit.");
});

test("an invoice with a credit note can't be changed or voided", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);

  const id = await issued(client, mensah, "invoice");

  await client.postJson(path(mensah, `/invoices/${id}/credit-notes`), credit());
  (await client.patchJson(path(mensah, `/invoices/${id}`), await invoiceInput(mensah))).assertUnprocessable().assertJsonPath("message", "INV-0001 has a credit note, so it can't be changed.");
  (await client.postJson(path(mensah, `/invoices/${id}/void`))).assertUnprocessable().assertJsonPath("message", "INV-0001 has a credit note, so it can't be voided.");
});

test("voiding a credit note takes its entry out, so what it credited is owed again; its number isn't used again", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);

  const id = await issued(client, mensah, "invoice");
  const note = await client.postJson(path(mensah, `/invoices/${id}/credit-notes`), credit());

  (await client.postJson(path(mensah, `/credit-notes/${note.json("id")}/void`))).assertOk().assertJsonPath("status", "void").assertJsonPath("entry_id", null).assertJsonPath("voided_by", "Ama").assertJsonPath("number", "CN-0001");
  assert.equal(await Entry.where("id", Number(note.json("entry_id"))).exists(), false);
  (await client.getJson(path(mensah, `/invoices/${id}`))).assertJsonPath("owed", 12000).assertJsonPath("credits", []).assertJsonPath("credited", [0]);
  (await client.postJson(path(mensah, `/credit-notes/${note.json("id")}/void`))).assertUnprocessable().assertJsonPath("message", "CN-0001 is already void.");
  (await client.postJson(path(mensah, `/invoices/${id}/credit-notes`), credit())).assertCreated().assertJsonPath("number", "CN-0002");

  const second = await client.getJson(path(mensah, "/credit-notes"));

  assert.deepEqual(second.json("counts"), { all: 2, issued: 1, void: 1 });
  await mensah.update({ lock_date: "2026-10-15" });
  (await client.postJson(path(mensah, `/credit-notes/${second.json("rows.0.id")}/void`))).assertUnprocessable().assertJsonPath("message", "The books are locked up to 2026-10-15, so CN-0002 can't be voided.");
});

test("a credit note on a bill is the supplier's, under their number, and reverses the bill's entry", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);

  const id = await issued(client, mensah, "bill", { lines: [{ description: "Stock", account_id: (await account(mensah, "1200")).id, quantity: 2, price: 5000, tax_rate_id: (await taxRate(mensah, "VAT 20%")).id }] });

  (await client.postJson(path(mensah, `/bills/${id}/credit-notes`), credit({ number: " " }))).assertUnprocessable().assertJsonValidationErrors({ number: "Enter the supplier's number for the credit note." });

  const response = await client.postJson(path(mensah, `/bills/${id}/credit-notes`), credit({ number: "TS-C1", lines: [{ line: 0, quantity: 2 }] }));

  response.assertCreated().assertJsonPath("number", "TS-C1").assertJsonPath("kind", "bill").assertJsonPath("invoice_number", "TS-4301").assertJsonPath("total", 12000);

  const entry = await Entry.where("id", Number(response.json("entry_id"))).firstOrFail();

  assert.equal(entry.description, "Credit note from Tema Supplies");
  assert.deepEqual(await postings(entry.id), [["1200", 0, 10000], ["2100", 0, 2000], ["2000", 12000, 0]]);
  const other = await issued(client, mensah, "bill", { number: "TS-4302" });

  (await client.postJson(path(mensah, `/bills/${other}/credit-notes`), credit({ number: "ts-c1" }))).assertUnprocessable().assertJsonValidationErrors({ number: "Tema Supplies' credit note ts-c1 is already in." });
  (await client.getJson(path(mensah, `/bills/${id}`))).assertJsonPath("status", "credited").assertJsonPath("owed", 0);
  assert.equal((await client.getJson(path(mensah, "/supplier-credit-notes"))).json("total"), 1);
  assert.equal((await client.getJson(path(mensah, "/credit-notes"))).json("total"), 0);
});

test("a credit note settles its own invoice first: the contact's older invoice stays owed", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);

  const older = await issued(client, mensah, "invoice", { date: "2026-09-01", due_date: "2026-09-30" });
  const newer = await issued(client, mensah, "invoice", { date: "2026-10-01" });

  await client.postJson(path(mensah, `/invoices/${newer}/credit-notes`), credit({ lines: [{ line: 0, quantity: 2 }] }));
  (await client.getJson(path(mensah, `/invoices/${newer}`))).assertJsonPath("owed", 0).assertJsonPath("status", "credited");
  (await client.getJson(path(mensah, `/invoices/${older}`))).assertJsonPath("owed", 12000);
});

test("credit beyond what's owed on the invoice stays with the contact, as credit not yet due", async () => {
  const { mensah, people } = await world();
  const cash = await account(mensah, "1000");

  await who.signIn(people.Ama);

  const id = await issued(client, mensah, "invoice");

  await client.postJson(path(mensah, `/invoices/${id}/payments`), { date: "2026-10-10", amount: 12000, account_id: cash.id, reference: "" });
  await client.postJson(path(mensah, `/invoices/${id}/credit-notes`), credit({ lines: [{ line: 0, quantity: 2 }] }));

  const report = await client.getJson(path(mensah, "/reports/ageing?side=Receivables"));

  assert.deepEqual(report.json("rows.0.ageing"), { not_due: -12000, up_to_30: 0, up_to_60: 0, up_to_90: 0, over_90: 0, total: -12000 });
  (await client.getJson(path(mensah, `/invoices/${id}`))).assertJsonPath("status", "credited");
});

test("the VAT summary nets a credit note off what its document's kind adds to", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);

  const invoice = await issued(client, mensah, "invoice");
  const bill = await issued(client, mensah, "bill");

  const vat = async () => (await client.getJson(path(mensah, "/reports/vat-summary?period=last-month"))).json("rows.0") as { code: string; collected: number[]; paid: number[]; net: number[] };

  assert.deepEqual([(await vat()).collected, (await vat()).paid], [[2000], [2000]]);
  await client.postJson(path(mensah, `/invoices/${invoice}/credit-notes`), credit());
  // Half the invoice credited: 1000 off what was collected, and nothing paid.
  assert.deepEqual([(await vat()).collected, (await vat()).paid, (await vat()).net], [[1000], [2000], [-1000]]);
  await client.postJson(path(mensah, `/bills/${bill}/credit-notes`), credit({ number: "TS-C1" }));
  // The whole bill credited: the 2000 paid in all comes off paid, and what's collected is untouched.
  assert.deepEqual([(await vat()).collected, (await vat()).paid], [[1000], [0]]);
});

test("the list: tabs, a search by number, invoice or customer, a day range; one credit note; a viewer; another organisation", async () => {
  const { mensah, bakery, people } = await world();

  await who.signIn(people.Ama);

  const first = await issued(client, mensah, "invoice");
  const second = await issued(client, mensah, "invoice", { contact_id: (await contact(mensah, "Kumasi Traders")).id });

  await client.postJson(path(mensah, `/invoices/${first}/credit-notes`), credit());

  const other = await client.postJson(path(mensah, `/invoices/${second}/credit-notes`), credit({ date: "2026-10-20" }));

  await client.postJson(path(mensah, `/credit-notes/${other.json("id")}/void`));

  const list = await client.getJson(path(mensah, "/credit-notes"));

  list.assertOk().assertJsonPath("total", 2).assertJsonPath("recorded", 2).assertJsonPath("page_size", 25).assertJsonPath("rows.0.number", "CN-0002");
  assert.deepEqual(list.json("counts"), { all: 2, issued: 1, void: 1 });
  assert.equal((await client.getJson(path(mensah, "/credit-notes?show=void"))).json("total"), 1);
  assert.equal((await client.getJson(path(mensah, "/credit-notes?search=kumasi"))).json("total"), 1);
  assert.equal((await client.getJson(path(mensah, "/credit-notes?search=INV-0001"))).json("total"), 1);
  assert.equal((await client.getJson(path(mensah, "/credit-notes?from=2026-10-16"))).json("total"), 1);
  (await client.getJson(path(mensah, "/credit-notes?show=other"))).assertUnprocessable().assertJsonValidationErrors({ show: "Choose what to show from the list." });
  (await client.getJson(path(mensah, `/credit-notes/${other.json("id")}`))).assertOk().assertJsonPath("status", "void");
  await who.signIn(people.Efua);
  (await client.getJson(path(mensah, "/credit-notes"))).assertOk();
  (await client.postJson(path(mensah, `/invoices/${first}/credit-notes`), credit())).assertForbidden();
  (await client.postJson(path(mensah, `/credit-notes/${other.json("id")}/void`))).assertForbidden();
  await who.signIn(people.Esi);
  (await client.getJson(path(bakery, `/credit-notes/${other.json("id")}`))).assertNotFound();
  (await client.postJson(path(bakery, `/invoices/${first}/credit-notes`), credit())).assertNotFound();
});

test("a supplier's number can't be an entry's reference, and the books' settings refuse a taken next credit note", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);

  const id = await issued(client, mensah, "bill");

  (await client.postJson(path(mensah, `/bills/${id}/credit-notes`), credit({ number: "TS-4301" }))).assertUnprocessable().assertJsonValidationErrors({ number: "TS-4301 is already another entry's reference." });

  const invoice = await issued(client, mensah, "invoice");

  await client.postJson(path(mensah, `/invoices/${invoice}/credit-notes`), credit());
  (await client.patchJson(path(mensah, "/books"), { reference_prefix: "JE-", next_reference: 1, invoice_prefix: "INV-", next_invoice: 2, credit_note_prefix: "CN-", next_credit_note: 1, lock_date: null }))
    .assertUnprocessable().assertJsonValidationErrors({ next_credit_note: "CN-0001 is already a credit note's number." });
});
