import assert from "node:assert/strict";
import { after, afterEach, beforeEach, test } from "node:test";
import type { MailFake } from "@hex-js/hex";
import { Mail } from "@hex-js/hex";
import { createTestClient, useDatabase } from "@hex-js/testing";
import InvoiceMail from "#app/Mail/InvoiceMail";
import Today from "#app/Support/Today";
import { createApp } from "#bootstrap/app";
import { contact, invoiceInput, issued, path, signer, world } from "#tests/support/books";

// An invoice emailed to its customer (I9, H44): POST …/invoices/{invoice}/email queues a mail to the customer's address with the
// invoice as a PDF attached — the file the download gives — and marks the invoice as sent. A draft or a void invoice isn't sent, nor to a customer
// with no email address; a viewer can't; an organisation you aren't in is a 404. Each test rolled back; today is the 2nd of November 2026.
const app = createApp();
const client = await createTestClient(app);
const who = signer(client);
let mail: MailFake;

useDatabase(app);
beforeEach(async () => {
  mail = Mail.fake();
  who.forget();
  Today.set("2026-11-02");
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
afterEach(() => Today.set(null));
after(() => client.close());

// Mensah & Sons with an invoice issued to Accra Wholesale, who have an address to send to.
async function ready() {
  const { mensah, bakery, people } = await world();

  await mensah.update({ email: "accounts@mensah.test" });
  await (await contact(mensah, "Accra Wholesale")).update({ email: "pay@accrawholesale.test" });
  await who.signIn(people.Ama);

  return { mensah, bakery, people, id: await issued(client, mensah, "invoice") };
}

test("emailed: queued to the customer with the invoice's PDF attached, named by its number, and the invoice marked as sent", async () => {
  const { mensah, id } = await ready();
  const sent = (await client.postJson(path(mensah, `/invoices/${id}/email`), { message: "Thank you for your custom, Kofi." })).assertOk();

  sent.assertJsonPath("sent_by", "Ama");
  assert.notEqual(sent.json("sent_at"), null);
  mail.assertQueuedTimes(InvoiceMail, 1);
  mail.assertNothingSent();

  const queued = mail.queuedMail[0]!.message;
  const number = String(sent.json("number"));

  assert.deepEqual(queued.to.map((one) => one.address), ["pay@accrawholesale.test"]);
  assert.deepEqual(queued.cc, []);
  assert.equal(queued.subject, `Invoice ${number} from Mensah & Sons Trading`);
  assert.deepEqual(queued.replyTo?.address, "accounts@mensah.test");
  assert.equal(queued.from.name, "Mensah & Sons Trading");
  assert.match(queued.text, new RegExp(`Mensah & Sons Trading has sent you invoice ${number}: GHS 120\\.00, due 31 Oct 2026\\.`));
  assert.match(queued.text, /Thank you for your custom, Kofi\./);
  assert.match(queued.text, /attached as a PDF/);

  const [file] = queued.attachments;
  const download = (await client.getJson(path(mensah, `/invoices/${id}/pdf`))).assertOk();

  assert.equal(queued.attachments.length, 1);
  assert.equal(file!.name, `${number}.pdf`);
  assert.equal(file!.type, "application/pdf");
  assert.equal(Buffer.from(file!.content, "base64").subarray(0, 8).toString(), "%PDF-1.7");
  assert.equal(Buffer.from(file!.content, "base64").length, download.bytes().length);
  assert.deepEqual(JSON.parse(JSON.stringify(queued)).attachments, queued.attachments);
});

test("a copy to the sender if they ask; the reply goes to the sender when the organisation has no address", async () => {
  const { mensah, id } = await ready();

  await mensah.update({ email: "" });
  (await client.postJson(path(mensah, `/invoices/${id}/email`), { copy: true })).assertOk();

  const queued = mail.queuedMail[0]!.message;

  assert.deepEqual(queued.cc.map((one) => one.address), ["ama@mensah.test"]);
  assert.equal(queued.replyTo?.address, "ama@mensah.test");
  assert.doesNotMatch(queued.text, /Thank you/);
});

test("sent again: another mail, and it stays marked as sent by whoever first sent it, when it was", async () => {
  const { mensah, people, id } = await ready();
  const first = (await client.postJson(path(mensah, `/invoices/${id}/email`))).assertOk();

  await who.signIn(people.Kofi);

  const again = (await client.postJson(path(mensah, `/invoices/${id}/email`))).assertOk();

  mail.assertQueuedTimes(InvoiceMail, 2);
  assert.equal(again.json("sent_by"), "Ama");
  assert.equal(again.json("sent_at"), first.json("sent_at"));
});

test("not a draft, not a void invoice, not to a customer with no address: 422 each, in words, and nothing queued or marked", async () => {
  const { mensah, id } = await ready();
  const draft = Number((await client.postJson(path(mensah, "/invoices"), await invoiceInput(mensah))).assertCreated().json("id"));

  (await client.postJson(path(mensah, `/invoices/${draft}/email`))).assertUnprocessable().assertJsonPath("message", "Issue the invoice before emailing it.");

  await (await contact(mensah, "Accra Wholesale")).update({ email: "" });

  const noAddress = (await client.postJson(path(mensah, `/invoices/${id}/email`))).assertUnprocessable();

  assert.deepEqual(noAddress.json("errors.email"), ["Accra Wholesale has no email address: add one to the contact first."]);
  assert.equal((await client.getJson(path(mensah, `/invoices/${id}`))).json("sent_at"), null);

  await (await contact(mensah, "Accra Wholesale")).update({ email: "pay@accrawholesale.test" });
  (await client.postJson(path(mensah, `/invoices/${id}/void`))).assertOk();
  (await client.postJson(path(mensah, `/invoices/${id}/email`))).assertUnprocessable();
  mail.assertNothingQueued();
});

test("a message of more than 1,000 characters is refused; a viewer can't send; an organisation you aren't in is a 404; no one signed in, 401", async () => {
  const { mensah, bakery, people, id } = await ready();

  (await client.postJson(path(mensah, `/invoices/${id}/email`), { message: "x".repeat(1001) })).assertUnprocessable();
  (await client.postJson(path(bakery, `/invoices/${id}/email`))).assertNotFound();
  await who.signIn(people.Efua);
  (await client.postJson(path(mensah, `/invoices/${id}/email`))).assertForbidden();
  (await client.postJson("/api/logout")).assertNoContent();
  (await client.postJson(path(mensah, `/invoices/${id}/email`))).assertStatus(401);
  mail.assertNothingQueued();
});

// ---------- Credit notes (H46) ----------

async function credited() {
  const ctx = await ready();
  const made = (await client.postJson(path(ctx.mensah, `/invoices/${ctx.id}/credit-notes`), { date: "2026-10-20", reason: "Two returned damaged", lines: [{ line: 0, quantity: 1 }] })).assertCreated();

  return { ...ctx, note: Number(made.json("id")), number: String(made.json("number")) };
}

test("a credit note emailed: queued to the customer with its PDF attached, named by its number, saying what it credits", async () => {
  const { mensah, note, number } = await credited();

  (await client.postJson(path(mensah, `/credit-notes/${note}/email`), { message: "Sorry about the damage.", copy: true })).assertOk();
  mail.assertQueuedTimes(InvoiceMail, 1);

  const queued = mail.queuedMail[0]!.message;
  const download = (await client.getJson(path(mensah, `/credit-notes/${note}/pdf`))).assertOk();

  assert.deepEqual(queued.to.map((one) => one.address), ["pay@accrawholesale.test"]);
  assert.deepEqual(queued.cc.map((one) => one.address), ["ama@mensah.test"]);
  assert.equal(queued.subject, `Credit note ${number} from Mensah & Sons Trading`);
  assert.match(queued.text, new RegExp(`has sent you credit note ${number}: GHS 60\\.00, credited against INV-\\d+\\.`));
  assert.match(queued.text, /Sorry about the damage\./);
  assert.match(queued.text, /The credit note is attached as a PDF\./);
  assert.equal(queued.attachments[0]!.name, `${number}.pdf`);
  assert.equal(Buffer.from(queued.attachments[0]!.content, "base64").length, download.bytes().length);
});

test("a credit note isn't emailed when it's void, to a customer with no address, by a viewer, or a supplier's", async () => {
  const { mensah, people, id, note } = await credited();

  await (await contact(mensah, "Accra Wholesale")).update({ email: "" });
  (await client.postJson(path(mensah, `/credit-notes/${note}/email`))).assertUnprocessable();
  await (await contact(mensah, "Accra Wholesale")).update({ email: "pay@accrawholesale.test" });
  (await client.postJson(path(mensah, `/credit-notes/${note}/void`))).assertOk();
  const voided = (await client.postJson(path(mensah, `/credit-notes/${note}/email`))).assertUnprocessable();

  assert.match(String(voided.json("message")), /^CN-\d+ is void\.$/);

  const bill = await issued(client, mensah, "bill");
  const supplier = (await client.postJson(path(mensah, `/bills/${bill}/credit-notes`), { number: "SC-0001", date: "2026-10-20", reason: "Short delivery", lines: [{ line: 0, quantity: 1 }] })).assertCreated();

  (await client.postJson(path(mensah, `/credit-notes/${supplier.json("id")}/email`))).assertNotFound();

  const fresh = Number((await client.postJson(path(mensah, `/invoices/${id}/credit-notes`), { date: "2026-10-21", reason: "Again", lines: [{ line: 0, quantity: 1 }] })).assertCreated().json("id"));

  await who.signIn(people.Efua);
  (await client.postJson(path(mensah, `/credit-notes/${fresh}/email`))).assertForbidden();
  mail.assertNothingQueued();
});
