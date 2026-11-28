import assert from "node:assert/strict";
import { after, afterEach, beforeEach, test } from "node:test";
import { createTestClient, useDatabase } from "@hex-js/testing";
import Today from "#app/Support/Today";
import { createApp } from "#bootstrap/app";
import { account, book, line, path, record, signer, world } from "#tests/support/books";

// The cash flow statement (P11) and the VAT summary (P12): GET /api/organisations/{organisation}/reports/cash-flow and
// …/vat-summary. Everyone in the organisation reads them. Each test rolled back; today is the 2nd of November 2026.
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

type Row = { account_id: number | null; code: string | null; name: string; amounts: number[] };
type Flow = { rows: Row[]; totals: number[] };

test("cash flow for the year: what each account brought into cash and bank, by class, and what the dollars did", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);

  const response = await client.getJson(path(mensah, "/reports/cash-flow?period=this-year"));
  const operating = response.json("operating") as Flow;
  const financing = response.json("financing") as Flow;

  response.assertOk().assertJsonPath("currency", "GHS").assertJsonPath("recorded", true);
  assert.deepEqual(response.json("columns"), [{ from: "2026-01-01", to: "2026-12-31" }]);
  assert.deepEqual(operating.rows.map((row) => [row.code, row.name, row.amounts]), [["4000", "Sales", [68000]], ["6000", "Rent", [-2000]]]);
  assert.deepEqual(operating.totals, [66000]);
  assert.deepEqual(financing.rows.map((row) => [row.code, row.amounts]), [["3000", [220000]]]);
  assert.deepEqual((response.json("investing") as Flow).rows, []);
  // Cash and bank began the year at 30000 and ended at 326000: the 286000 that moved, and the dollars' 10000 gain.
  assert.deepEqual([response.json("start"), response.json("net_change"), response.json("exchange"), response.json("end")], [[30000], [286000], [10000], [326000]]);
});

test("cash flow with last year beside it; a period with nothing in it", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);

  const response = await client.getJson(path(mensah, "/reports/cash-flow?period=this-year&compare=year"));

  assert.deepEqual((response.json("operating") as Flow).rows.map((row) => row.amounts), [[68000, 30000], [-2000, 0]]);
  assert.deepEqual([response.json("start"), response.json("end"), response.json("exchange")], [[30000, 0], [326000, 30000], [10000, 0]]);

  const empty = await client.getJson(path(mensah, "/reports/cash-flow?period=this-month"));

  empty.assertJsonPath("recorded", false);
  assert.deepEqual([empty.json("start"), empty.json("net_change"), empty.json("end")], [[326000], [0], [326000]]);
});

test("a class chosen for an account moves it; a move between cash accounts isn't cash flow; the opening balances are cash at the start", async () => {
  const { mensah, people } = await world();
  const cash = await account(mensah, "1000");
  const mobile = await account(mensah, "1020");
  const equipment = await account(mensah, "1500");
  const equity = await account(mensah, "3900");

  await who.signIn(people.Ama);
  (await client.putJson(path(mensah, "/opening-balances"), { date: "2026-01-01", amounts: [{ account_id: cash.id, amount: 50000, parties: [] }], rates: {} })).assertOk();
  await record(client, mensah, [
    ["2026-02-01", "Float to mobile money", [line(mobile.id, 10000), line(cash.id, 0, 10000)], null],
    ["2026-02-10", "A till", [line(equipment.id, 8000), line(cash.id, 0, 8000)], null],
  ], 2);

  const response = await client.getJson(path(mensah, "/reports/cash-flow?period=this-year"));

  // The opening 50000 is cash at the start; the float moved nothing out of cash and bank; the till is investing.
  assert.deepEqual((response.json("investing") as Flow).rows.map((row) => [row.code, row.amounts]), [["1500", [-8000]]]);
  assert.deepEqual((response.json("operating") as Flow).rows, []);
  assert.deepEqual([response.json("start"), response.json("net_change"), response.json("end")], [[50000], [-8000], [42000]]);
  assert.equal((response.json("financing") as Flow).rows.some((row) => row.account_id == equity.id), false);

  // Choosing the class of an account moves it: the till as operating.
  (await client.patchJson(path(mensah, `/accounts/${equipment.id}`), { type: "asset", code: "1500", name: "Equipment", sub_type: "Fixed assets", currency: "GHS", description: "", cash_flow: "operating" })).assertOk();
  assert.deepEqual(((await client.getJson(path(mensah, "/reports/cash-flow?period=this-year"))).json("operating") as Flow).rows.map((row) => row.code), ["1500"]);
});

test("the VAT summary: what each Tax account collected and paid, and the net to pay", async () => {
  const { mensah, people } = await world();
  const cash = await account(mensah, "1000");
  const sales = await account(mensah, "4000");
  const rent = await account(mensah, "6000");
  const vat = await account(mensah, "2100");

  await who.signIn(people.Ama);
  await record(client, mensah, [
    ["2026-10-05", "A sale with VAT", [line(cash.id, 11500), line(sales.id, 0, 10000), line(vat.id, 0, 1500)], null],
    ["2026-10-12", "Rent with input VAT", [line(rent.id, 1000), line(vat.id, 150), line(cash.id, 0, 1150)], null],
    ["2026-10-28", "Paid to the tax office", [line(vat.id, 500), line(cash.id, 0, 500)], null],
    ["2026-09-10", "September's sale", [line(cash.id, 2300), line(sales.id, 0, 2000), line(vat.id, 0, 300)], null],
  ]);

  const response = await client.getJson(path(mensah, "/reports/vat-summary?period=last-month&compare=previous"));
  const rows = response.json("rows") as { code: string; name: string; collected: number[]; paid: number[]; net: number[] }[];
  const row = rows.find((one) => one.code == "2100");

  response.assertOk().assertJsonPath("recorded", true);
  assert.deepEqual(response.json("columns"), [{ from: "2026-10-01", to: "2026-10-31" }, { from: "2026-09-01", to: "2026-09-30" }]);
  assert.deepEqual([row?.name, row?.collected, row?.paid, row?.net], ["VAT payable", [1500, 300], [650, 0], [850, 300]]);
  // The other Tax account is there, with nothing in it.
  assert.deepEqual(rows.map((one) => one.code), ["2100", "2110"]);
  assert.deepEqual(response.json("totals"), { collected: [1500, 300], paid: [650, 0], net: [850, 300] });
});

test("a viewer reads both; another organisation's books are its own; signed out is refused", async () => {
  const { mensah, bakery, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);
  await who.signIn(people.Efua);
  (await client.getJson(path(mensah, "/reports/cash-flow"))).assertOk();
  (await client.getJson(path(mensah, "/reports/vat-summary"))).assertOk();
  (await client.getJson(path(bakery, "/reports/cash-flow"))).assertNotFound();
  (await client.getJson(path(mensah, "/reports/cash-flow?period=never"))).assertUnprocessable().assertJsonValidationErrors({ period: "Choose a period from the list." });
  (await client.postJson("/api/logout")).assertNoContent();
  who.forget();
  (await client.getJson(path(mensah, "/reports/vat-summary"))).assertUnauthorised();
});
