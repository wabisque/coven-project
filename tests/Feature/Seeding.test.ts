import assert from "node:assert/strict";
import { after, afterEach, beforeEach, test } from "node:test";
import { createTestClient, useDatabase } from "@hex-js/testing";
import Organisation from "#app/Models/Organisation";
import Today from "#app/Support/Today";
import { createApp } from "#bootstrap/app";
import DatabaseSeeder from "#database/seeders/DatabaseSeeder";

// The sample world `hex db:seed` makes for development (the stub's, ported): Mensah & Sons' year of books, booked through the
// same code Ledger's pages use, and read back through the reports. The figures are the stub's own on the sample's day, the 2nd
// of November 2026. Rolled back.
const app = createApp();
const client = await createTestClient(app);

useDatabase(app);
beforeEach(async () => {
  Today.set("2026-11-02");
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
afterEach(() => Today.set(null));
after(() => client.close());

type Figure = { amount: number; change: number | null };

test("the seeded year adds up to what the stub's sample year does", async () => {
  await new DatabaseSeeder().run();

  const mensah = await Organisation.where("name", "Mensah & Sons Trading").firstOrFail();
  const path = (rest: string) => `/api/organisations/${mensah.id}${rest}`;

  (await client.postJson("/api/login", { email: "ama@mensah.test", password: "password" })).assertOk();

  const balance = await client.getJson(path("/reports/trial-balance"));
  const rows = balance.json("rows") as { code: string | null; debit: number[]; credit: number[] }[];
  const standing = (code: string | null) => rows.find((row) => row.code == code && (code !== null || true));

  // Debits equal credits, and each account stands where the stub's sample has it.
  assert.deepEqual(balance.json("totals"), { debit: [44731300], credit: [44731300] });
  assert.deepEqual([standing("1000")?.debit, standing("1010")?.debit, standing("1020")?.debit, standing("1030")?.debit], [[543050], [10565850], [638950], [960000]]);
  assert.deepEqual([standing("1100")?.debit, standing("1200")?.debit, standing("2000")?.credit, standing("2100")?.debit], [[664980], [216041], [1180100], [2060579]]);
  assert.deepEqual([standing("4000")?.credit, standing("4100")?.credit, standing("5000")?.debit, standing("6010")?.debit], [[24927350], [3651850], [13641000], [4560000]]);
  assert.deepEqual(rows.find((row) => row.code === null)?.credit, [12000]);

  const dashboard = await client.getJson(path("/dashboard?period=year"));
  const figures = dashboard.json("figures") as Record<string, Figure>;

  assert.deepEqual([figures.cash?.amount, figures.income?.amount, figures.expenses?.amount, figures.profit?.amount], [12707850, 28779200, 22631850, 6147350]);
  dashboard.assertJsonPath("owed", { receivable: 664980, payable: 1180100 }).assertJsonPath("entry_count", 264).assertJsonPath("opening_entered", true).assertJsonPath("chart_reviewed", true);

  const invoices = await client.getJson(path("/invoices"));

  invoices.assertJsonPath("total", 12).assertJsonPath("owed", 664980).assertJsonPath("overdue", 664980);
  assert.deepEqual(invoices.json("counts"), { all: 12, draft: 1, awaiting: 0, overdue: 1, paid: 9, void: 1 });

  const bills = await client.getJson(path("/bills"));

  bills.assertJsonPath("total", 20).assertJsonPath("owed", 1180100).assertJsonPath("overdue", 0);
  assert.deepEqual(bills.json("counts"), { all: 20, draft: 0, awaiting: 2, overdue: 0, paid: 18, void: 0 });

  const ageing = await client.getJson(path("/reports/ageing"));

  ageing.assertJsonPath("balance", 664980);
  assert.deepEqual(ageing.json("totals"), { not_due: 0, up_to_30: 664980, up_to_60: 0, up_to_90: 0, over_90: 0, total: 664980 });

  const profit = await client.getJson(path("/reports/profit-and-loss?period=this-year"));

  assert.deepEqual([profit.json("net_profit"), profit.json("gross_profit")], [[6159350], [15150200]]);
  assert.deepEqual((await client.getJson(path("/reports/vat-summary?period=this-year"))).json("totals"), { collected: [1696170], paid: [3696749], net: [-2000579] });

  // The numbers it hands out: invoices from INV-0001 in date order, the supplier's own on bills, journal entries from JE-0001.
  const numbered = (invoices.json("rows") as { number: string | null; status: string }[]).map((row) => row.number);

  assert.equal(numbered.includes("INV-0011"), true);
  assert.equal(numbered.filter((number) => number === null).length, 1);
  assert.equal((bills.json("rows") as { number: string }[]).some((row) => row.number == "TS-4320"), true);
  (await client.getJson(path("/entries?search=JE-0001"))).assertJsonPath("total", 1);
  (await client.getJson(path("/books"))).assertOk().assertJsonPath("next_invoice", 12);
});
