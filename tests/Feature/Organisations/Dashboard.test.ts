import assert from "node:assert/strict";
import { after, afterEach, beforeEach, test } from "node:test";
import { createTestClient, useDatabase } from "@hex-js/testing";
import Today from "#app/Support/Today";
import { createApp } from "#bootstrap/app";
import { account, book, owing, path, signer, world } from "#tests/support/books";

// The dashboard (D1–D8): GET /api/organisations/{organisation}/dashboard. Everyone in the organisation reads it. Each test
// rolled back.
const app = createApp();
const client = await createTestClient(app);
const who = signer(client);

useDatabase(app);
beforeEach(async () => {
  who.forget();
  Today.set("2026-12-02");
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
afterEach(() => Today.set(null));
after(() => client.close());

type Figure = { amount: number; change: number | null };

test("the quarter so far: cash, income, expenses and profit, each against as far into the quarter before", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);

  const response = await client.getJson(path(mensah, "/dashboard?period=quarter"));
  const figures = response.json("figures") as Record<"cash" | "income" | "expenses" | "profit", Figure>;

  response.assertOk().assertJsonPath("currency", "GHS");
  // October to the 2nd of December against July to the 1st of September, as far into it: 5000 against 13000 of income.
  assert.deepEqual(figures.income, { amount: 5000, change: -61.5 });
  assert.deepEqual(figures.expenses, { amount: 2000, change: null });
  assert.deepEqual(figures.profit, { amount: 3000, change: -76.9 });
  // Cash and bank at the day's rates: 326000, against 323000 on the 1st of September.
  assert.deepEqual(figures.cash, { amount: 326000, change: 0.9 });
});

test("the month and the year: the stretch each covers", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);

  const month = (await client.getJson(path(mensah, "/dashboard"))).json("figures") as Record<string, Figure>;
  const year = (await client.getJson(path(mensah, "/dashboard?period=year"))).json("figures") as Record<string, Figure>;

  assert.deepEqual([month.income, month.expenses, month.profit], [{ amount: 0, change: null }, { amount: 0, change: null }, { amount: 0, change: null }]);
  // The fiscal year so far: 68000 of sales, less the rent; the year before's 30000 came in December, after the 2nd.
  assert.deepEqual([year.income, year.expenses, year.profit], [{ amount: 68000, change: null }, { amount: 2000, change: null }, { amount: 66000, change: null }]);
});

test("six months of income and expenses, the latest entries, and what the books ask for", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);

  const response = await client.getJson(path(mensah, "/dashboard"));
  const months = response.json("months") as { month: string; income: number; expenses: number }[];

  assert.deepEqual(months.map((one) => [one.month, one.income, one.expenses]), [["2026-07", 0, 0], ["2026-08", 0, 0], ["2026-09", 13000, 0], ["2026-10", 5000, 2000], ["2026-11", 0, 0], ["2026-12", 0, 0]]);

  const recent = response.json("recent") as { reference: string; description: string; account: string; amount: number }[];

  assert.deepEqual(recent.map((one) => [one.reference, one.account, one.amount]), [["JE-0007", "Rent", -2000], ["JE-0006", "Sales", 5000], ["JE-0005", "Sales", 13000], ["JE-0004", "Owner's equity", 120000], ["JE-0003", "Sales", 50000]]);
  response.assertJsonPath("entry_count", 7).assertJsonPath("opening_entered", false).assertJsonPath("chart_reviewed", true);
});

test("what's owed each way, and the opening balances when they've been entered", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await owing(client, mensah);
  (await client.getJson(path(mensah, "/dashboard"))).assertJsonPath("owed", { receivable: 9000, payable: 5000 });
  (await client.putJson(path(mensah, "/opening-balances"), { date: "2026-01-01", amounts: [{ account_id: (await account(mensah, "1000")).id, amount: 1000, parties: [] }], rates: {} })).assertOk();

  const response = await client.getJson(path(mensah, "/dashboard"));

  response.assertJsonPath("opening_entered", true).assertJsonPath("entry_count", 7);
});

test("an organisation with nothing recorded; a viewer; what isn't a period; another organisation; signed out", async () => {
  const { mensah, bakery, people } = await world();

  await who.signIn(people.Esi);

  const empty = await client.getJson(path(bakery, "/dashboard"));

  empty.assertOk().assertJsonPath("entry_count", 0).assertJsonPath("recent", []).assertJsonPath("figures.cash", { amount: 0, change: null });
  assert.equal((empty.json("months") as unknown[]).length, 6);
  await who.signIn(people.Efua);
  (await client.getJson(path(mensah, "/dashboard"))).assertOk();
  (await client.getJson(path(mensah, "/dashboard?period=decade"))).assertUnprocessable().assertJsonValidationErrors({ period: "Choose a period from the list." });
  (await client.getJson(path(bakery, "/dashboard"))).assertNotFound();
  (await client.postJson("/api/logout")).assertNoContent();
  who.forget();
  (await client.getJson(path(mensah, "/dashboard"))).assertUnauthorised();
});
