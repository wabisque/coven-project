import assert from "node:assert/strict";
import { after, afterEach, beforeEach, test } from "node:test";
import { createTestClient, useDatabase } from "@hex-js/testing";
import Today from "#app/Support/Today";
import { createApp } from "#bootstrap/app";
import { account, book, path, signer, world } from "#tests/support/books";

// An organisation's statements (P1–P10): GET /api/organisations/{organisation}/reports/profit-and-loss, …/balance-sheet,
// …/trial-balance and …/general-ledger. Everyone in it reads them; another organisation's account is a 404. Each test rolled
// back; today is the 2nd of November 2026.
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
type Section = { label: string; groups: { label: string; rows: Row[]; totals: number[] }[]; totals: number[] };

const rowsOf = (section: Section) => section.groups.flatMap((group) => group.rows);
const amountOf = (section: Section, name: string) => rowsOf(section).find((row) => row.name == name)?.amounts;

test("profit and loss for the fiscal year: income by sub-type, the unrealised gain a row of its own, the profit", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);

  const response = await client.getJson(path(mensah, "/reports/profit-and-loss?period=this-year"));

  response.assertOk().assertJsonPath("currency", "GHS").assertJsonPath("recorded", true);
  assert.deepEqual(response.json("columns"), [{ from: "2026-01-01", to: "2026-12-31" }]);

  const income = response.json("income") as Section;
  const expenses = response.json("expenses") as Section;

  assert.deepEqual(amountOf(income, "Sales"), [68000]);
  assert.deepEqual(amountOf(income, "Unrealised exchange gain"), [10000]);
  assert.deepEqual(income.totals, [78000]);
  assert.deepEqual(income.groups.map((group) => group.label), ["Operating income", "Other income"]);
  assert.deepEqual(amountOf(expenses, "Rent"), [2000]);
  assert.deepEqual(expenses.totals, [2000]);
  assert.deepEqual((response.json("cost_of_sales") as Section).totals, [0]);
  assert.deepEqual(response.json("gross_profit"), [78000]);
  assert.deepEqual(response.json("net_profit"), [76000]);
  // Equity and the balance sheet's accounts aren't in it, and nothing is a negative zero.
  assert.equal(rowsOf(income).some((row) => row.name == "Cash on hand"), false);
  assert.equal(JSON.stringify(response.json("income")).includes("-0,"), false);
});

test("a period with nothing recorded says so; the opening balances aren't something recorded in it", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);

  const response = await client.getJson(path(mensah, "/reports/profit-and-loss?period=this-month"));

  response.assertOk().assertJsonPath("recorded", false);
  assert.deepEqual(response.json("columns"), [{ from: "2026-11-01", to: "2026-11-30" }]);
  assert.deepEqual(response.json("net_profit"), [0]);
  assert.deepEqual((await client.getJson(path(mensah, "/reports/profit-and-loss?period=last-month"))).json("columns"), [{ from: "2026-10-01", to: "2026-10-31" }]);
  (await client.getJson(path(mensah, "/reports/profit-and-loss?period=last-month"))).assertJsonPath("recorded", true);

  await client.putJson(path(mensah, "/opening-balances"), { date: "2020-01-01", amounts: [{ account_id: (await account(mensah, "1000")).id, amount: 1000, parties: [] }], rates: {} });
  (await client.getJson(path(mensah, "/reports/profit-and-loss?period=custom&from=2020-01-01&to=2020-12-31"))).assertJsonPath("recorded", false);
});

test("the periods follow the fiscal year, and what a report is compared with", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);

  const columns = async (query: string) => (await client.getJson(path(mensah, `/reports/profit-and-loss?${query}`))).json("columns");

  assert.deepEqual(await columns("period=this-quarter"), [{ from: "2026-10-01", to: "2026-12-31" }]);
  assert.deepEqual(await columns("period=last-quarter&compare=previous"), [{ from: "2026-07-01", to: "2026-09-30" }, { from: "2026-04-01", to: "2026-06-30" }]);
  assert.deepEqual(await columns("period=year-to-date&compare=year"), [{ from: "2026-01-01", to: "2026-11-02" }, { from: "2025-01-01", to: "2025-11-02" }]);
  assert.deepEqual(await columns("period=last-year&compare=previous"), [{ from: "2025-01-01", to: "2025-12-31" }, { from: "2024-01-01", to: "2024-12-31" }]);
  assert.deepEqual(await columns("period=custom&from=2026-10-10&to=2026-10-19&compare=previous"), [{ from: "2026-10-10", to: "2026-10-19" }, { from: "2026-09-30", to: "2026-10-09" }]);
  assert.deepEqual(await columns("period=custom&from=2026-02-01&to=2026-01-01"), [{ from: "2026-02-01", to: "2026-02-01" }]);

  await mensah.update({ fiscal_year_start: 4 });
  assert.deepEqual(await columns("period=this-year"), [{ from: "2026-04-01", to: "2027-03-31" }]);
  assert.deepEqual(await columns("period=this-quarter"), [{ from: "2026-10-01", to: "2026-12-31" }]);
  assert.deepEqual(await columns("period=year-to-date"), [{ from: "2026-04-01", to: "2026-11-02" }]);

  // April 2026 to March 2027: September's dollar sale (13000), October's sale (5000), the gain on the dollars (10000) less
  // the rent (2000). The year before it: 2025-12-15's and March's sales, and no gain, there being no dollars yet.
  const response = await client.getJson(path(mensah, "/reports/profit-and-loss?period=this-year&compare=year"));

  assert.deepEqual(response.json("net_profit"), [26000, 80000]);
});

test("a comparison is a column beside the first: last year's, the month before's", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);

  const response = await client.getJson(path(mensah, "/reports/profit-and-loss?period=this-year&compare=year"));

  assert.deepEqual(response.json("columns"), [{ from: "2026-01-01", to: "2026-12-31" }, { from: "2025-01-01", to: "2025-12-31" }]);
  assert.deepEqual(amountOf(response.json("income") as Section, "Sales"), [68000, 30000]);
  assert.deepEqual(response.json("net_profit"), [76000, 30000]);
});

test("the balance sheet: assets, equity with earlier years' and current year earnings, and both sides equal", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);

  const response = await client.getJson(path(mensah, "/reports/balance-sheet"));

  response.assertOk().assertJsonPath("recorded", true);
  assert.deepEqual(response.json("columns"), [{ from: null, to: "2026-11-02" }]);

  const assets = response.json("assets") as Section;
  const equity = response.json("equity") as Section;

  assert.deepEqual(amountOf(assets, "Cash on hand"), [183000]);
  // The dollar account at the latest rate, 13: 11000 cents.
  assert.deepEqual(amountOf(assets, "Ecobank USD account"), [143000]);
  assert.deepEqual(assets.totals, [326000]);
  assert.deepEqual((response.json("liabilities") as Section).totals, [0]);
  assert.deepEqual(amountOf(equity, "Owner's equity"), [220000]);
  assert.deepEqual(amountOf(equity, "Earlier years' earnings"), [30000]);
  assert.deepEqual(amountOf(equity, "Current year earnings"), [76000]);
  assert.deepEqual(equity.groups.map((group) => group.label), ["Owner's equity", "Retained earnings", "Other equity", "Current year earnings"]);
  assert.deepEqual(equity.totals, [326000]);
  assert.deepEqual(response.json("liabilities_and_equity"), assets.totals);
});

test("the balance sheet on an earlier day, with the month before beside it", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);

  const response = await client.getJson(path(mensah, "/reports/balance-sheet?as_at=2026-10-31&compare=previous"));

  assert.deepEqual(response.json("columns"), [{ from: null, to: "2026-10-31" }, { from: null, to: "2026-09-30" }]);
  assert.deepEqual(amountOf(response.json("assets") as Section, "Cash on hand"), [183000, 180000]);
  assert.deepEqual((response.json("assets") as Section).totals, [326000, 323000]);
  assert.deepEqual(response.json("liabilities_and_equity"), [326000, 323000]);
  // Before anything was recorded: nothing, and it says so.
  (await client.getJson(path(mensah, "/reports/balance-sheet?as_at=2025-01-01"))).assertJsonPath("recorded", false);
  assert.deepEqual((await client.getJson(path(mensah, "/reports/balance-sheet?as_at=2025-06-30&compare=year"))).json("liabilities_and_equity"), [0, 0]);
});

test("an archived account with nothing in it is left out of a statement; with something in it, it's there", async () => {
  const { mensah, people } = await world();
  const van = await account(mensah, "1520");

  await who.signIn(people.Ama);
  await book(client, mensah);

  const names = async () => rowsOf((await client.getJson(path(mensah, "/reports/balance-sheet"))).json("assets") as Section).map((row) => row.name);

  assert.equal((await names()).includes("Delivery van (sold)"), false);
  assert.equal(van.archived, true);
  assert.equal((await names()).includes("Cash on hand"), true);
});

test("the trial balance: each account as a debit or a credit, debits equal credits", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);

  const response = await client.getJson(path(mensah, "/reports/trial-balance"));
  const rows = response.json("rows") as { account_id: number | null; code: string | null; name: string; type: string; debit: number[]; credit: number[] }[];
  const by = (name: string) => rows.find((row) => row.name == name);

  response.assertOk();
  assert.deepEqual([by("Cash on hand")?.debit, by("Cash on hand")?.credit], [[183000], [0]]);
  assert.deepEqual([by("Ecobank USD account")?.debit, by("Owner's equity")?.credit, by("Sales")?.credit, by("Rent")?.debit], [[143000], [220000], [68000], [2000]]);
  assert.deepEqual([by("Earlier years' earnings")?.credit, by("Earlier years' earnings")?.account_id], [[30000], null]);
  assert.deepEqual([by("Unrealised exchange gain")?.credit, by("Unrealised exchange gain")?.type], [[10000], "income"]);
  assert.deepEqual(response.json("totals"), { debit: [328000], credit: [328000] });
  // In the order of the types, then of the codes.
  assert.deepEqual(rows.filter((row) => row.code).map((row) => row.code), [...rows.filter((row) => row.code).map((row) => row.code)].sort((a, b) => ((a ?? "") < (b ?? "") ? -1 : 1)));
  assert.equal(rows.some((row) => row.name == "Delivery van (sold)"), false);
});

test("the trial balance's income and expenses start with the fiscal year", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);

  const response = await client.getJson(path(mensah, "/reports/trial-balance?as_at=2026-03-31&compare=year"));
  const sales = (response.json("rows") as { name: string; credit: number[] }[]).find((row) => row.name == "Sales");

  // On the 31st of March 2026 this year's sales are March's alone: 2025-12-15's came the year before, and is earlier years'.
  // A year earlier there was nothing.
  assert.deepEqual(sales?.credit, [50000, 0]);
  assert.deepEqual((response.json("rows") as { name: string; credit: number[] }[]).find((row) => row.name == "Earlier years' earnings")?.credit, [30000, 0]);
  assert.deepEqual(response.json("totals.debit"), response.json("totals.credit"));
});

test("the general ledger: an account's balance before, its lines with the running balance, its balance after", async () => {
  const { mensah, people } = await world();
  const cash = await account(mensah, "1000");

  await who.signIn(people.Ama);
  await book(client, mensah);

  const response = await client.getJson(path(mensah, `/reports/general-ledger?period=custom&from=2026-10-01&to=2026-10-31&account=${cash.id}`));
  const ledger = response.json("accounts") as { code: string; currency: string; opening: number; debit: number; credit: number; closing: number; lines: { reference: string; description: string; debit: number; credit: number; balance: number }[] }[];

  response.assertOk().assertJsonPath("recorded", true);
  assert.equal(ledger.length, 1);
  assert.deepEqual([ledger[0]?.code, ledger[0]?.currency, ledger[0]?.opening, ledger[0]?.debit, ledger[0]?.credit, ledger[0]?.closing], ["1000", "GHS", 180000, 5000, 2000, 183000]);
  assert.deepEqual(ledger[0]?.lines.map((one) => [one.reference, one.description, one.debit, one.credit, one.balance]), [["JE-0006", "Sale", 5000, 0, 185000], ["JE-0007", "Rent", 0, 2000, 183000]]);
});

test("the general ledger of everything: the accounts with a balance or lines, in code order; income starts with the fiscal year, in the account's own currency", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);

  const response = await client.getJson(path(mensah, "/reports/general-ledger?period=custom&from=2026-10-01&to=2026-10-31"));
  const ledger = response.json("accounts") as { code: string; opening: number; closing: number; currency: string }[];
  const by = (code: string) => ledger.find((one) => one.code == code);

  assert.deepEqual(ledger.map((one) => one.code), ["1000", "1030", "3000", "4000", "6000"]);
  // Sales began this year at 63000 (the year before's 30000 is earlier years'): the credits of 2026-03-10 and 2026-09-01.
  assert.deepEqual([by("4000")?.opening, by("4000")?.closing], [63000, 68000]);
  assert.deepEqual([by("6000")?.opening, by("6000")?.closing], [0, 2000]);
  // The dollar account is in dollars' cents: 11000, not 143000.
  assert.deepEqual([by("1030")?.currency, by("1030")?.opening, by("1030")?.closing], ["USD", 11000, 11000]);
  assert.deepEqual([by("3000")?.opening, by("3000")?.closing], [220000, 220000]);
});

type PagedAccount = { account_id: number; code: string; opening: number; closing: number; debit: number; credit: number; line_count: number; offset: number; lines: { entry_id: number; balance: number }[] };

test("the general ledger unpaged has every line, and says so", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);

  const response = await client.getJson(path(mensah, "/reports/general-ledger?period=custom&from=2026-10-01&to=2026-10-31"));

  assert.equal(response.json("paging"), null);
  assert.ok((response.json("accounts") as PagedAccount[]).every((one) => one.offset == 0 && one.line_count == one.lines.length));
});

test("the general ledger in pages of lines: they run on through the accounts, each account saying what's true of all of it", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);

  const range = "period=custom&from=2026-01-01&to=2026-12-31";
  const whole = (await client.getJson(path(mensah, `/reports/general-ledger?${range}`))).json("accounts") as PagedAccount[];
  const total = whole.reduce((sum, one) => sum + one.lines.length, 0);
  const first = await client.getJson(path(mensah, `/reports/general-ledger?${range}&page=1&per_page=2`));
  const pages = Number(first.json("paging.pages"));
  const gathered = new Map<number, { lines: unknown[]; offsets: number[] }>();

  assert.ok(pages > 2 && total > 4);
  assert.deepEqual([first.json("paging.page"), first.json("paging.page_size"), first.json("paging.total")], [1, 2, total]);

  for(let page = 1; page <= pages; page++) {
    const accounts = (await client.getJson(path(mensah, `/reports/general-ledger?${range}&page=${page}&per_page=2`))).json("accounts") as PagedAccount[];

    // At most the page's size in lines (an account with none but a balance takes a place); the first account may carry on from the
    // last page's, and the last may go on on the next.
    assert.ok(accounts.reduce((sum, one) => sum + Math.max(1, one.lines.length), 0) <= 2);

    for(const one of accounts) {
      const made = gathered.get(one.account_id) ?? { lines: [], offsets: [] };

      made.lines.push(...one.lines);
      made.offsets.push(one.offset);
      gathered.set(one.account_id, made);

      const all = whole.find((each) => each.account_id == one.account_id);

      assert.deepEqual([one.opening, one.closing, one.debit, one.credit, one.line_count], [all?.opening, all?.closing, all?.debit, all?.credit, all?.lines.length]);
    }
  }

  assert.deepEqual([...gathered.keys()], whole.map((one) => one.account_id));

  for(const one of whole) {
    assert.deepEqual(gathered.get(one.account_id)?.lines, one.lines);
    assert.equal(gathered.get(one.account_id)?.offsets[0], 0);
  }
});

test("…a page past the last is the last; the page size is for the asker to choose, within reason", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);

  const range = "period=custom&from=2026-01-01&to=2026-12-31";
  const last = await client.getJson(path(mensah, `/reports/general-ledger?${range}&page=999&per_page=2`));
  const huge = await client.getJson(path(mensah, `/reports/general-ledger?${range}&page=1&per_page=100000`));
  const tiny = await client.getJson(path(mensah, `/reports/general-ledger?${range}&page=1&per_page=0`));

  assert.equal(last.json("paging.page"), last.json("paging.pages"));
  assert.equal(huge.json("paging.page_size"), 500);
  assert.equal(huge.json("paging.pages"), 1);
  assert.equal(tiny.json("paging.page_size"), 1);
});

test("the general ledger of one account with nothing in it still lists it; of another organisation's, a 404", async () => {
  const { mensah, bakery, people } = await world();
  const van = await account(mensah, "6020");

  await who.signIn(people.Ama);
  await book(client, mensah);

  const response = await client.getJson(path(mensah, `/reports/general-ledger?period=this-month&account=${van.id}`));

  assert.deepEqual((response.json("accounts") as { code: string; lines: unknown[] }[]).map((one) => [one.code, one.lines.length]), [["6020", 0]]);
  (await client.getJson(path(mensah, `/reports/general-ledger?account=${(await account(bakery, "1000")).id}`))).assertNotFound();
});

test("what isn't a period, a day or a comparison is refused, on its field", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  (await client.getJson(path(mensah, "/reports/profit-and-loss?period=sometime"))).assertUnprocessable().assertJsonValidationErrors({ period: "Choose a period from the list." });
  (await client.getJson(path(mensah, "/reports/profit-and-loss?period=custom&from=yesterday"))).assertUnprocessable().assertJsonValidationErrors({ from: "Enter the day the period starts." });
  (await client.getJson(path(mensah, "/reports/profit-and-loss?period=custom&to=2026-02-30"))).assertUnprocessable().assertJsonValidationErrors({ to: "Enter the day the period ends." });
  (await client.getJson(path(mensah, "/reports/profit-and-loss?compare=never"))).assertUnprocessable().assertJsonValidationErrors({ compare: "Choose what to compare it with." });
  (await client.getJson(path(mensah, "/reports/balance-sheet?as_at=tomorrow"))).assertUnprocessable().assertJsonValidationErrors({ as_at: "Enter the day the report is as at." });
  (await client.getJson(path(mensah, "/reports/trial-balance?compare=never"))).assertUnprocessable().assertJsonValidationErrors({ compare: "Choose what to compare it with." });
});

test("a viewer reads every report; one in no organisation of this one is refused; each organisation sees only its own books", async () => {
  const { mensah, bakery, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);
  await who.signIn(people.Efua);

  for(const report of ["profit-and-loss", "balance-sheet", "trial-balance", "general-ledger"])
    (await client.getJson(path(mensah, `/reports/${report}`))).assertOk();

  (await client.getJson(path(bakery, "/reports/profit-and-loss"))).assertNotFound();
  await who.signIn(people.Esi);
  (await client.getJson(path(bakery, "/reports/profit-and-loss?period=this-year"))).assertOk().assertJsonPath("recorded", false);
  assert.deepEqual((await client.getJson(path(bakery, "/reports/balance-sheet"))).json("liabilities_and_equity"), [0]);
  (await client.getJson(path(mensah, "/reports/profit-and-loss"))).assertNotFound();
});

test("signed out, a report is a 401", async () => {
  const { mensah } = await world();

  (await client.getJson(path(mensah, "/reports/profit-and-loss"))).assertUnauthorised();
});
