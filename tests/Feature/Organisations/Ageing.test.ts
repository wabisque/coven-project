import assert from "node:assert/strict";
import { after, afterEach, beforeEach, test } from "node:test";
import { createTestClient, useDatabase } from "@hex-js/testing";
import Today from "#app/Support/Today";
import { createApp } from "#bootstrap/app";
import { contact, owing, path, signer, world } from "#tests/support/books";

// What's owed (K2, P13): GET /api/organisations/{organisation}/reports/ageing, GET …/contacts/{contact} — a contact's page —
// and what the contacts' list says each owes and is owed. Payments settle the oldest charges first. Each test rolled back;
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

type Ageing = { not_due: number; up_to_30: number; up_to_60: number; up_to_90: number; over_90: number; total: number };
type AgeingRow = { contact_id: number; name: string; archived: boolean; ageing: Ageing };

const ageing = (not_due: number, up_to_30: number, up_to_60: number, up_to_90: number, over_90: number, total: number): Ageing => ({ not_due, up_to_30, up_to_60, up_to_90, over_90, total });

test("receivables ageing: each contact's charges, what the payments left of them, by how overdue", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await owing(client, mensah);

  const response = await client.getJson(path(mensah, "/reports/ageing?side=Receivables"));
  const rows = response.json("rows") as AgeingRow[];

  response.assertOk().assertJsonPath("side", "Receivables").assertJsonPath("as_at", "2026-11-02").assertJsonPath("balance", 9000).assertJsonPath("recorded", true);
  // The 12000 paid settled Accra Wholesale's oldest, 10000, and 2000 of the next: 4000 of that, 49 days late, is left.
  assert.deepEqual(rows.map((row) => [row.name, row.ageing]), [
    ["Accra Wholesale", ageing(4000, 0, 4000, 0, 0, 8000)],
    ["Kumasi Traders", ageing(0, 0, 3000, 0, 0, 3000)],
    ["Tamale Stores", ageing(-2000, 0, 0, 0, 0, -2000)],
  ]);
  assert.deepEqual(response.json("totals"), ageing(2000, 0, 7000, 0, 0, 9000));
  assert.equal(rows.some((row) => row.archived), false);
});

test("payables ageing, and the report as at an earlier day: only what was dated by then", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await owing(client, mensah);

  const payables = await client.getJson(path(mensah, "/reports/ageing?side=Payables"));

  assert.deepEqual((payables.json("rows") as AgeingRow[]).map((row) => [row.name, row.ageing]), [["Tema Supplies", ageing(0, 5000, 0, 0, 0, 5000)]]);
  payables.assertJsonPath("balance", 5000);

  // On the 1st of July: only the first 10000 was charged, due the day before.
  const earlier = await client.getJson(path(mensah, "/reports/ageing?side=Receivables&as_at=2026-07-01"));

  assert.deepEqual((earlier.json("rows") as AgeingRow[]).map((row) => [row.name, row.ageing]), [["Accra Wholesale", ageing(0, 10000, 0, 0, 0, 10000)]]);
  earlier.assertJsonPath("balance", 10000);
  (await client.getJson(path(mensah, "/reports/ageing?as_at=2020-01-01"))).assertJsonPath("recorded", false).assertJsonPath("balance", 0);
  // Two months on, the bill due on 10-20 is 72 days late.
  assert.deepEqual((await client.getJson(path(mensah, "/reports/ageing?side=Payables&as_at=2026-12-31"))).json("rows.0.ageing"), ageing(0, 0, 0, 5000, 0, 5000));
});

test("a contact's page: their sides as their kind shows them, the lines newest first with the balance after each", async () => {
  const { mensah, people } = await world();
  const accra = await contact(mensah, "Accra Wholesale");

  await who.signIn(people.Ama);
  await owing(client, mensah);

  const response = await client.getJson(path(mensah, `/contacts/${accra.id}`));
  const receivable = response.json("receivable") as { ageing: Ageing; lines: { reference: string; account: string; due_date: string | null; charged: number; paid: number; balance: number }[] };

  response.assertOk().assertJsonPath("currency", "GHS").assertJsonPath("today", "2026-11-02").assertJsonPath("contact.name", "Accra Wholesale").assertJsonPath("contact.owes", 8000).assertJsonPath("contact.owed", 0).assertJsonPath("contact.has_lines", true);
  assert.deepEqual(receivable.ageing, ageing(4000, 0, 4000, 0, 0, 8000));
  assert.deepEqual(receivable.lines.map((one) => [one.reference, one.account, one.due_date, one.charged, one.paid, one.balance]), [
    ["JE-0006", "Accounts receivable", null, 0, 12000, 8000],
    ["JE-0005", "Accounts receivable", "2026-11-19", 4000, 0, 20000],
    ["JE-0002", "Accounts receivable", "2026-09-14", 6000, 0, 16000],
    ["JE-0001", "Accounts receivable", "2026-06-30", 10000, 0, 10000],
  ]);
  // A customer has no payable side until a line is on it.
  response.assertJsonPath("payable", null);

  const tema = await client.getJson(path(mensah, `/contacts/${(await contact(mensah, "Tema Supplies")).id}`));

  tema.assertJsonPath("receivable", null).assertJsonPath("payable.ageing.total", 5000).assertJsonPath("contact.owed", 5000);

  const both = await client.getJson(path(mensah, `/contacts/${(await contact(mensah, "Adom Traders")).id}`));

  both.assertJsonPath("receivable.lines", []).assertJsonPath("payable.lines", []).assertJsonPath("contact.has_lines", false);
});

test("the contacts' list says what each owes and is owed; another organisation's contact is a 404", async () => {
  const { mensah, bakery, people } = await world();

  await who.signIn(people.Ama);
  await owing(client, mensah);

  const rows = (await client.getJson(path(mensah, "/contacts"))).json("contacts") as { name: string; owes: number; owed: number; has_lines: boolean }[];
  const by = (name: string) => rows.find((row) => row.name == name);

  assert.deepEqual([by("Accra Wholesale")?.owes, by("Accra Wholesale")?.owed, by("Accra Wholesale")?.has_lines], [8000, 0, true]);
  assert.deepEqual([by("Tamale Stores")?.owes, by("Tema Supplies")?.owed, by("Harbor Studio")?.owes, by("Harbor Studio")?.has_lines], [-2000, 5000, 0, false]);
  (await client.getJson(path(bakery, `/contacts/${(await contact(mensah, "Accra Wholesale")).id}`))).assertNotFound();
  (await client.getJson(path(mensah, `/contacts/${(await contact(mensah, "Accra Wholesale")).id}`))).assertOk();
});

test("a viewer reads them; what isn't a side or a day is refused; signed out is refused", async () => {
  const { mensah, people } = await world();
  const accra = await contact(mensah, "Accra Wholesale");

  await who.signIn(people.Ama);
  await owing(client, mensah);
  await who.signIn(people.Efua);
  (await client.getJson(path(mensah, "/reports/ageing"))).assertOk();
  (await client.getJson(path(mensah, `/contacts/${accra.id}`))).assertOk();
  (await client.getJson(path(mensah, "/reports/ageing?side=Assets"))).assertUnprocessable().assertJsonValidationErrors({ side: "Choose Receivables or Payables." });
  (await client.getJson(path(mensah, "/reports/ageing?as_at=soon"))).assertUnprocessable().assertJsonValidationErrors({ as_at: "Enter the day the report is as at." });
  (await client.postJson("/api/logout")).assertNoContent();
  who.forget();
  (await client.getJson(path(mensah, "/reports/ageing"))).assertUnauthorised();
});
