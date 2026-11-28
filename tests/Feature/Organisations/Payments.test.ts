import assert from "node:assert/strict";
import { after, afterEach, beforeEach, test } from "node:test";
import { createTestClient, useDatabase } from "@hex-js/testing";
import Account from "#app/Models/Account";
import Entry from "#app/Models/Entry";
import EntryLine from "#app/Models/EntryLine";
import Today from "#app/Support/Today";
import { createApp } from "#bootstrap/app";
import { account, contact, issued, path, signer, taxRate, world } from "#tests/support/books";

// Payments on invoices and bills (I7): POST /api/organisations/{organisation}/invoices/{invoice}/payments, …/bills/{bill}/payments,
// DELETE …/payments/{entry}, GET …/invoices/payment-account. A payment is an entry that settles its own document first.
// Each test rolled back; today is the 2nd of November 2026.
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

  return lines.all().map((one) => [accounts.get(one.account_id), one.debit, one.credit, one.memo]);
}

test("a payment on an invoice: the cash in, the customer owing less, its entry marked as the invoice's", async () => {
  const { mensah, people } = await world();
  const cash = await account(mensah, "1000");

  await who.signIn(people.Abena);

  const id = await issued(client, mensah, "invoice");
  const response = await client.postJson(path(mensah, `/invoices/${id}/payments`), { date: "2026-10-10", amount: 5000, account_id: cash.id, reference: "MoMo 123" });

  response.assertOk().assertJsonPath("owed", 7000).assertJsonPath("status", "overdue");
  assert.deepEqual((response.json("payments") as { entry_reference: string; date: string; amount: number; account_name: string; reference: string; recorded_by: string }[]).map((one) => [one.entry_reference, one.date, one.amount, one.account_name, one.reference, one.recorded_by]), [["JE-0001", "2026-10-10", 5000, "Cash on hand", "MoMo 123", "Abena"]]);

  const entry = await Entry.where("organisation_id", mensah.id).where("source_type", "payment").firstOrFail();

  assert.deepEqual([entry.reference, entry.description, entry.source_id], ["JE-0001", "Payment from Accra Wholesale", id]);
  assert.deepEqual(await postings(entry.id), [["1000", 5000, 0, "MoMo 123"], ["1100", 0, 5000, "INV-0001"]]);
  assert.equal((await EntryLine.where("entry_id", entry.id).orderBy("id").get()).all()[1]?.contact_id, (await contact(mensah, "Accra Wholesale")).id);
  (await client.getJson(path(mensah, `/entries/${entry.id}`))).assertOk().assertJsonPath("entry.source", { kind: "payment", id, number: "INV-0001", on: "invoice" });
  (await client.deleteJson(path(mensah, `/entries/${entry.id}`))).assertUnprocessable();

  const rest = await client.postJson(path(mensah, `/invoices/${id}/payments`), { date: "2026-10-11", amount: 7000, account_id: cash.id, reference: "" });

  rest.assertOk().assertJsonPath("owed", 0).assertJsonPath("status", "paid");
  (await client.getJson(path(mensah, "/entries?search=JE-0002"))).assertJsonPath("total", 1);
});

test("a payment on a bill: Accounts payable debited, the cash out", async () => {
  const { mensah, people } = await world();
  const bank = await account(mensah, "1010");

  await who.signIn(people.Ama);

  const id = await issued(client, mensah, "bill");

  (await client.postJson(path(mensah, `/bills/${id}/payments`), { date: "2026-10-20", amount: 12000, account_id: bank.id, reference: "" })).assertOk().assertJsonPath("status", "paid").assertJsonPath("owed", 0);

  const entry = await Entry.where("organisation_id", mensah.id).where("source_type", "payment").firstOrFail();

  assert.equal(entry.description, "Payment to Tema Supplies");
  assert.deepEqual(await postings(entry.id), [["1010", 0, 12000, ""], ["2000", 12000, 0, "TS-4301"]]);
});

test("a payment settles its own invoice first, not the contact's oldest", async () => {
  const { mensah, people } = await world();
  const cash = await account(mensah, "1000");

  await who.signIn(people.Ama);

  const older = await issued(client, mensah, "invoice", { date: "2026-09-01", due_date: "2026-09-30" });
  const newer = await issued(client, mensah, "invoice", { date: "2026-10-01" });

  (await client.postJson(path(mensah, `/invoices/${newer}/payments`), { date: "2026-10-12", amount: 12000, account_id: cash.id, reference: "" })).assertOk().assertJsonPath("status", "paid");
  (await client.getJson(path(mensah, `/invoices/${older}`))).assertJsonPath("owed", 12000).assertJsonPath("status", "overdue");
});

test("each refusal, in the stub's words", async () => {
  const { mensah, people } = await world();
  const cash = await account(mensah, "1000");
  const sales = await account(mensah, "4000");
  const dollars = await account(mensah, "1030");
  const van = await account(mensah, "1520");

  await who.signIn(people.Ama);

  const id = await issued(client, mensah, "invoice");
  const pay = (more: object) => client.postJson(path(mensah, `/invoices/${id}/payments`), { date: "2026-10-10", amount: 1000, account_id: cash.id, reference: "", ...more });
  const refused = async (more: object, errors: Record<string, string>) => (await pay(more)).assertUnprocessable().assertJsonValidationErrors(errors);

  await refused({ date: "later" }, { date: "Enter the day it was paid." });
  await refused({ date: "2026-09-30" }, { date: "A payment can't be dated before its invoice." });
  await refused({ amount: 0 }, { amount: "Enter an amount above 0." });
  await refused({ amount: 10.5 }, { amount: "Enter an amount above 0." });
  await refused({ amount: 12001 }, { amount: "Only 120.00 is owed on INV-0001. A larger payment goes in Transactions, where it settles the customer's oldest invoices first." });
  await refused({ account_id: sales.id }, { account_id: "Choose the cash or bank account it went into." });
  await refused({ account_id: van.id }, { account_id: "Choose the cash or bank account it went into." });
  await refused({ account_id: null }, { account_id: "Choose the cash or bank account it went into." });
  await refused({ account_id: dollars.id }, { account_id: "Payments on invoices go into GHS accounts." });
  await refused({ reference: "R".repeat(61) }, { reference: "Keep the reference to 60 characters." });
  await mensah.update({ lock_date: "2026-10-10" });
  await refused({ date: "2026-10-10" }, { date: "The books are locked up to 2026-10-10: date it later." });
  await mensah.update({ lock_date: null });
  (await pay({ amount: 12000 })).assertOk();
  (await pay({})).assertUnprocessable();

  const draftId = Number((await client.postJson(path(mensah, "/invoices"), { contact_id: (await contact(mensah, "Accra Wholesale")).id, date: "2026-10-01", due_date: "2026-10-31", lines: [{ description: "G", account_id: sales.id, quantity: 1, price: 100, tax_rate_id: (await taxRate(mensah, "Exempt")).id }] })).json("id"));

  (await client.postJson(path(mensah, `/invoices/${draftId}/payments`), { date: "2026-10-10", amount: 100, account_id: cash.id, reference: "" })).assertUnprocessable();
});

test("once something's paid on it, an invoice can't be changed or voided; taking the payment out frees it", async () => {
  const { mensah, people } = await world();
  const cash = await account(mensah, "1000");

  await who.signIn(people.Ama);

  const id = await issued(client, mensah, "invoice");

  await client.postJson(path(mensah, `/invoices/${id}/payments`), { date: "2026-10-10", amount: 500, account_id: cash.id, reference: "" });
  (await client.postJson(path(mensah, `/invoices/${id}/void`))).assertUnprocessable().assertJsonPath("message", "Something's paid on INV-0001, so it can't be voided.");

  const entry = await Entry.where("organisation_id", mensah.id).where("source_type", "payment").firstOrFail();

  (await client.deleteJson(path(mensah, `/payments/${entry.id}`))).assertOk().assertJsonPath("owed", 12000).assertJsonPath("payments", []);
  assert.equal(await Entry.where("id", entry.id).exists(), false);
  (await client.postJson(path(mensah, `/invoices/${id}/void`))).assertOk();
});

test("a payment in the locked period can't be removed; one that isn't a payment, or another organisation's, is a 404", async () => {
  const { mensah, bakery, people } = await world();
  const cash = await account(mensah, "1000");

  await who.signIn(people.Ama);

  const id = await issued(client, mensah, "invoice");

  await client.postJson(path(mensah, `/invoices/${id}/payments`), { date: "2026-10-10", amount: 500, account_id: cash.id, reference: "" });

  const payment = await Entry.where("organisation_id", mensah.id).where("source_type", "payment").firstOrFail();
  const invoiceEntry = await Entry.where("organisation_id", mensah.id).where("source_type", "invoice").firstOrFail();

  await mensah.update({ lock_date: "2026-10-10" });
  (await client.deleteJson(path(mensah, `/payments/${payment.id}`))).assertUnprocessable().assertJsonPath("message", "The books are locked up to 2026-10-10, so this entry can't be removed.");
  await mensah.update({ lock_date: null });
  (await client.deleteJson(path(mensah, `/payments/${invoiceEntry.id}`))).assertNotFound();
  await who.signIn(people.Esi);
  (await client.deleteJson(path(bakery, `/payments/${payment.id}`))).assertNotFound();
});

test("the account the latest payment went into starts the next, for each kind", async () => {
  const { mensah, people } = await world();
  const bank = await account(mensah, "1010");
  const mobile = await account(mensah, "1020");

  await who.signIn(people.Ama);
  (await client.getJson(path(mensah, "/invoices/payment-account"))).assertOk().assertJsonPath("account_id", null);

  const id = await issued(client, mensah, "invoice");
  const bill = await issued(client, mensah, "bill");

  await client.postJson(path(mensah, `/invoices/${id}/payments`), { date: "2026-10-10", amount: 100, account_id: bank.id, reference: "" });
  await client.postJson(path(mensah, `/invoices/${id}/payments`), { date: "2026-10-11", amount: 100, account_id: mobile.id, reference: "" });
  (await client.getJson(path(mensah, "/invoices/payment-account"))).assertJsonPath("account_id", mobile.id);
  (await client.getJson(path(mensah, "/bills/payment-account"))).assertJsonPath("account_id", null);
  await client.postJson(path(mensah, `/bills/${bill}/payments`), { date: "2026-10-12", amount: 100, account_id: bank.id, reference: "" });
  (await client.getJson(path(mensah, "/bills/payment-account"))).assertJsonPath("account_id", bank.id);
});

test("a viewer can't record or remove a payment; another organisation's invoice is a 404", async () => {
  const { mensah, bakery, people } = await world();
  const cash = await account(mensah, "1000");

  await who.signIn(people.Ama);

  const id = await issued(client, mensah, "invoice");

  await client.postJson(path(mensah, `/invoices/${id}/payments`), { date: "2026-10-10", amount: 100, account_id: cash.id, reference: "" });

  const payment = await Entry.where("organisation_id", mensah.id).where("source_type", "payment").firstOrFail();

  await who.signIn(people.Efua);
  (await client.postJson(path(mensah, `/invoices/${id}/payments`), { date: "2026-10-10", amount: 100, account_id: cash.id, reference: "" })).assertForbidden();
  (await client.deleteJson(path(mensah, `/payments/${payment.id}`))).assertForbidden();
  (await client.getJson(path(mensah, "/invoices/payment-account"))).assertOk();
  await who.signIn(people.Esi);
  (await client.postJson(path(bakery, `/invoices/${id}/payments`), { date: "2026-10-10", amount: 100, account_id: cash.id, reference: "" })).assertNotFound();
});
