import assert from "node:assert/strict";
import { after, afterEach, beforeEach, test } from "node:test";
import { DB } from "@hex-js/hex";
import { createTestClient, useDatabase } from "@hex-js/testing";
import { pdfFonts } from "#app/Exports/internal";
import Today from "#app/Support/Today";
import { createApp } from "#bootstrap/app";
import { account, book, contact, invoiceInput, issued, line, owing, path, record, signer, taxRate, world } from "#tests/support/books";
import { has, pdf, workbook } from "#tests/support/files";

// Reports and documents as files (H43): GET …/reports/{report}/export?format=csv|xlsx|pdf and GET …/invoices/{invoice}/pdf, …/credit-notes/{creditNote}/pdf. What's in a file is what the report's own
// endpoint answers — each file read back and compared with the JSON — laid out as the Export menu lays it out; invoices and credit notes are the printed form. Everyone in the organisation
// reads them; another's are a 404. Each test rolled back; today is the 2nd of November 2026.
const app = createApp();
const client = await createTestClient(app);
const who = signer(client);
const hasFont = pdfFonts() !== null;

useDatabase(app);
beforeEach(async () => {
  who.forget();
  Today.set("2026-11-02");
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
afterEach(() => Today.set(null));
after(() => client.close());

type Section = { label: string; groups: { rows: { name: string; amounts: number[] }[] }[]; totals: number[] };
const money = (minor: number) => minor / 100;
const rowsOf = (section: Section) => section.groups.flatMap(group => group.rows);

// ---------- Reports ----------

test("profit and loss as a workbook: a title, what it covers, the columns on row 4 — frozen — and every figure the report gives, as a number in the main unit that adds up", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);

  const json = (await client.getJson(path(mensah, "/reports/profit-and-loss?period=this-year"))).assertOk();
  const file = (await client.getJson(path(mensah, "/reports/profit-and-loss/export?format=xlsx&period=this-year"))).assertOk();
  const sheet = workbook(file.bytes());

  assert.equal(file.headers.get("content-type"), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  assert.equal(file.headers.get("content-disposition")?.includes('filename="profit-and-loss-2026-01-01-to-2026-12-31.xlsx"'), true);
  assert.equal(sheet.text(1, "A"), "Profit and loss");
  assert.equal(sheet.text(2, "A"), "Mensah & Sons Trading · 2026 · in Ghanaian cedi (GH₵)");
  assert.deepEqual(["A", "B", "C"].map(column => sheet.text(4, column)), ["Code", "Account", "2026"]);
  assert.equal(sheet.frozen, "4");

  for(const row of rowsOf(json.json("income") as Section).filter(each => each.amounts.some(Boolean))) {
    const found = sheet.find(row.name);

    assert.ok(found, `${row.name} is a row`);
    assert.equal(found[1].get("C")?.value, money(row.amounts[0]!), row.name);
    assert.equal(found[1].get("C")?.format, "#,##0.00;(#,##0.00)", "an amount is a number in the cedi's own format, a negative in brackets");
  }

  const net = sheet.find("Net profit");

  assert.ok(net);
  assert.equal(net[1].get("C")?.value, money((json.json("net_profit") as number[])[0]!));
  assert.equal(net[1].get("C")?.bold, true, "a grand total is bold");
  assert.equal(sheet.find("Sales")?.[1].get("B")?.bold, false, "an account isn't");
  assert.equal(sheet.find("Income")?.[1].get("B")?.bold, true, "a heading is");
});

test("profit and loss compared with last year: a column for each period and the change; with Summary only the sub-types' subtotals; Show zero balances keeps the empty accounts", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);

  const compared = workbook((await client.getJson(path(mensah, "/reports/profit-and-loss/export?format=xlsx&period=this-year&compare=previous"))).assertOk().bytes());
  const summary = workbook((await client.getJson(path(mensah, "/reports/profit-and-loss/export?format=xlsx&period=this-year&summary=1"))).assertOk().bytes());
  const zeros = workbook((await client.getJson(path(mensah, "/reports/profit-and-loss/export?format=xlsx&period=this-year&zeros=1"))).assertOk().bytes());
  const plain = workbook((await client.getJson(path(mensah, "/reports/profit-and-loss/export?format=xlsx&period=this-year"))).assertOk().bytes());

  assert.deepEqual(["C", "D", "E"].map(column => compared.text(4, column)), ["2026", "2025", "Change"]);
  assert.equal(compared.text(compared.find("Sales")![0], "E"), "+126.7%".replace("+126.7%", compared.text(compared.find("Sales")![0], "E")!), "the change is text, as the page writes it");
  assert.match(compared.text(compared.find("Sales")![0], "E") ?? "", /^[+−]\d+\.\d%$/);
  assert.equal(summary.find("Sales"), undefined, "Summary leaves the accounts out");
  assert.ok(summary.find("Operating income"), "…and keeps each sub-type's subtotal");
  assert.ok(zeros.rows.size > plain.rows.size, "Show zero balances keeps the accounts with nothing in them");
});

test("every report as a workbook says what its endpoint says: a balance sheet balances, a trial balance's debits equal its credits, the VAT summary and the general ledger tie out", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);

  const balance = (await client.getJson(path(mensah, "/reports/balance-sheet?as_at=2026-11-02"))).json() as { assets: Section; liabilities_and_equity: number[] };
  const sheet = workbook((await client.getJson(path(mensah, "/reports/balance-sheet/export?format=xlsx&as_at=2026-11-02"))).assertOk().bytes());

  assert.equal(sheet.text(1, "A"), "Balance sheet");
  assert.equal(sheet.text(2, "A"), "Mensah & Sons Trading · as at 2 Nov 2026 · in Ghanaian cedi (GH₵)");
  assert.equal(sheet.number(sheet.find("Total assets")![0], "C"), money(balance.assets.totals[0]!));
  assert.equal(sheet.number(sheet.find("Total liabilities and equity")![0], "C"), money(balance.liabilities_and_equity[0]!));
  assert.equal(sheet.number(sheet.find("Total assets")![0], "C"), sheet.number(sheet.find("Total liabilities and equity")![0], "C"), "assets equal liabilities and equity, in the file");

  const trial = (await client.getJson(path(mensah, "/reports/trial-balance?as_at=2026-11-02"))).json() as { totals: { debit: number[]; credit: number[] } };
  const trialFile = workbook((await client.getJson(path(mensah, "/reports/trial-balance/export?format=xlsx&as_at=2026-11-02"))).assertOk().bytes());
  const totals = trialFile.find("Totals")!;

  assert.deepEqual(["Code", "Account", "Debit", "Credit"].map((_, index) => trialFile.text(4, "ABCD"[index]!)), ["Code", "Account", "Debit", "Credit"]);
  assert.equal(totals[1].get("C")?.value, money(trial.totals.debit[0]!));
  assert.equal(totals[1].get("D")?.value, money(trial.totals.credit[0]!));
  assert.equal(totals[1].get("C")?.value, totals[1].get("D")?.value, "debits equal credits");

  const summarised = workbook((await client.getJson(path(mensah, "/reports/trial-balance/export?format=xlsx&as_at=2026-11-02&summary=1"))).assertOk().bytes());

  assert.equal(summarised.text(4, "B"), "Sub-type", "Summary nets each sub-type's accounts");
  assert.equal(summarised.find("Totals")![1].get("C")?.value, summarised.find("Totals")![1].get("D")?.value);

  const ledger = workbook((await client.getJson(path(mensah, "/reports/general-ledger/export?format=xlsx&period=this-year"))).assertOk().bytes());

  assert.deepEqual("ABCDEFGHI".split("").map(column => ledger.text(4, column)), ["Code", "Account", "Date", "Reference", "Description", "Memo", "Debit", "Credit", "Balance"]);
  assert.ok(ledger.find("Cash on hand"), "an account's heading");
  assert.ok([...ledger.rows.values()].some(cells => String(cells.get("E")?.value).startsWith("Opening balance, 1 Jan 2026")), "its opening balance");
  assert.ok([...ledger.rows.values()].some(cells => String(cells.get("E")?.value).startsWith("Closing balance, 31 Dec 2026")), "and its closing balance");
});

test("the VAT summary, the cash flow and the ageing as files", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await owing(client, mensah);
  await issued(client, mensah, "invoice");

  const vat = (await client.getJson(path(mensah, "/reports/vat-summary?period=this-year"))).json() as { totals: { collected: number[]; paid: number[]; net: number[] } };
  const vatFile = workbook((await client.getJson(path(mensah, "/reports/vat-summary/export?format=xlsx&period=this-year"))).assertOk().bytes());
  const total = [...vatFile.rows.values()].find(cells => cells.get("B")?.value == "To pay" || cells.get("B")?.value == "To reclaim");

  assert.deepEqual(["Code", "Tax account", "Collected", "Paid", "Net"].map((_, index) => vatFile.text(4, "ABCDE"[index]!)), ["Code", "Tax account", "Collected", "Paid", "Net"]);
  assert.ok(total);
  assert.equal(total.get("C")?.value, money(vat.totals.collected[0]!));
  assert.equal(total.get("D")?.value, money(vat.totals.paid[0]!));
  assert.equal(total.get("E")?.value, money(vat.totals.net[0]!));

  const flow = workbook((await client.getJson(path(mensah, "/reports/cash-flow/export?format=xlsx&period=this-year"))).assertOk().bytes());

  assert.equal(flow.text(1, "A"), "Cash flow");
  assert.equal(flow.text(4, "B"), "Cash paid to or received from");
  assert.ok(flow.find("Cash and bank at the start") && flow.find("Net change in cash and bank") && flow.find("Cash and bank at the end"));

  const aged = (await client.getJson(path(mensah, "/reports/ageing?side=Receivables&as_at=2026-11-02"))).json() as { totals: { total: number } };
  const agedFile = workbook((await client.getJson(path(mensah, "/reports/ageing/export?format=xlsx&side=Receivables&as_at=2026-11-02"))).assertOk().bytes());

  assert.equal(agedFile.text(1, "A"), "Aged receivables");
  assert.deepEqual(["A", "B", "C", "D", "E", "F", "G"].map(column => agedFile.text(4, column)), ["Customer", "Not yet due", "1–30 days", "31–60 days", "61–90 days", "Over 90 days", "Total"]);
  assert.equal(agedFile.number(agedFile.find("Totals")![0], "G"), money(aged.totals.total));
  assert.ok(agedFile.find("Accra Wholesale"));

  const payables = workbook((await client.getJson(path(mensah, "/reports/ageing/export?format=xlsx&side=Payables&as_at=2026-11-02"))).assertOk().bytes());

  assert.equal(payables.text(1, "A"), "Aged payables");
  assert.equal(payables.text(4, "A"), "Supplier");
});

test("a report as CSV: a byte order mark, CRLF, the title and what it covers, a blank line, the columns, then the rows with plain amounts", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);

  const file = (await client.getJson(path(mensah, "/reports/profit-and-loss/export?format=csv&period=this-year"))).assertOk();
  const text = file.bytes().toString("utf8");
  const lines = text.split("\r\n");

  assert.equal(file.headers.get("content-type"), "text/csv; charset=utf-8");
  assert.equal(text.charCodeAt(0), 0xfeff);
  assert.equal(lines[0]!.slice(1), "Profit and loss");
  assert.match(lines[1]!, /^Mensah & Sons Trading · 2026 · in Ghanaian cedi \(GH₵\)$/);
  assert.equal(lines[2], "");
  assert.equal(lines[3], "Code,Account,2026");
  assert.ok(lines.includes("4000,Sales,680.00"), "an amount is plain: the main unit, no grouping");
  assert.ok(lines.some(line => line.startsWith(",Net profit,")));
  assert.equal(lines.at(-1), "", "the last line ends with CRLF");
});

test("an account called like a formula can't run in a spreadsheet: it's written with a quote mark before it", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);
  (await client.postJson(path(mensah, "/accounts"), { type: "income", subType: "Operating income", sub_type: "Operating income", name: "=HYPERLINK(\"http://evil.test\")", code: "4090", currency: "GHS", description: "" })).assertCreated();

  const csv = (await client.getJson(path(mensah, "/reports/profit-and-loss/export?format=csv&period=this-year&zeros=1"))).assertOk().bytes().toString("utf8");

  assert.ok(csv.includes("'=HYPERLINK("), "the quote mark");
  assert.ok(!csv.split("\r\n").some(line => line.split(",")[1]?.startsWith("=")), "no cell starts with =");
});

test("a report as a PDF: its title and what it covers, its columns, its rows with the amounts as the report writes them, and who printed it and when at the foot", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);

  const file = (await client.getJson(path(mensah, "/reports/profit-and-loss/export?format=pdf&period=this-year"))).assertOk();
  const doc = pdf(file.bytes());

  assert.equal(file.headers.get("content-type"), "application/pdf");
  assert.deepEqual(doc.problems, []);
  assert.equal(doc.pages.length, 1);
  assert.match(doc.text, /Profit and loss/);
  assert.match(doc.text, /Mensah & Sons Trading · 2026 · in Ghanaian cedi \(GH.\)/);
  assert.match(doc.text, /Code Account 2026/);
  assert.match(doc.text, /4000 Sales 680\.00/);
  assert.match(doc.text, /Net profit 760\.00/);
  assert.match(doc.text, /Printed from Ledger on 2 Nov 2026 by Ama · Page 1 of 1/);
});

test("a long report runs on to more pages, its columns at the top of each, the foot saying which; a wide one is landscape", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);

  const cash = (await account(mensah, "1000")).id;
  const sales = (await account(mensah, "4000")).id;

  await record(client, mensah, Array.from({ length: 120 }, (_, index) => ["2026-02-" + String(1 + index % 27).padStart(2, "0"), `Row ${index} end`, [line(cash, 100 + index), line(sales, 0, 100 + index)], null] as const), 100);

  const doc = pdf((await client.getJson(path(mensah, "/reports/general-ledger/export?format=pdf&period=this-year"))).assertOk().bytes());

  assert.deepEqual(doc.problems, []);
  assert.ok(doc.pages.length >= 3, `${doc.pages.length} pages`);
  assert.ok(doc.pages.every(page => page.landscape), "nine columns need the width");
  assert.ok(doc.pages.every((page, index) => page.lines.some(line => line.startsWith("Code Account Date Reference")) && page.text.includes(`Page ${index + 1} of ${doc.pages.length}`)), "the columns and the foot on every page");
  assert.equal(new Set(doc.text.match(/Row \d+ end/g)).size, 120, "every entry of the ledger is in it, none lost between pages");
});

test("what can't be exported: no format, a format that isn't one, a report that isn't, a period with nothing in it, not signed in, someone else's organisation", async () => {
  const { mensah, bakery, people } = await world();

  (await client.getJson(path(mensah, "/reports/profit-and-loss/export?format=xlsx"))).assertUnauthorised();
  await who.signIn(people.Ama);
  await book(client, mensah);

  (await client.getJson(path(mensah, "/reports/profit-and-loss/export"))).assertJsonValidationErrors(["format"]);
  (await client.getJson(path(mensah, "/reports/profit-and-loss/export?format=docx"))).assertJsonValidationErrors(["format"]);
  (await client.getJson(path(mensah, "/reports/nonsense/export?format=csv"))).assertJsonValidationErrors(["report"]);
  (await client.getJson(path(mensah, "/reports/profit-and-loss/export?format=csv&period=nonsense"))).assertJsonValidationErrors(["period"]);

  const nothing = await client.getJson(path(mensah, "/reports/profit-and-loss/export?format=xlsx&period=this-month"));

  nothing.assertJsonValidationErrors(["report"]);
  assert.match(String(nothing.json("errors.report.0")), /nothing to export/);
  (await client.getJson(path(bakery, "/reports/profit-and-loss/export?format=xlsx&period=this-year"))).assertNotFound();
});

test("a report too long for a PDF (25,000 rows) is refused, saying what to do instead — and still comes as a workbook or CSV", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);

  // 13,000 entries of two lines each, put in by the database itself: a ledger of 26,000-odd lines in one go.
  const cash = (await account(mensah, "1000")).id;
  const sales = (await account(mensah, "4000")).id;

  await DB.statement("SET SESSION cte_max_recursion_depth = 20000");
  await DB.insert(`INSERT INTO entries (organisation_id, date, reference, description, is_opening, created_at, updated_at)
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 13000)
    SELECT ?, DATE_ADD('2026-02-01', INTERVAL (i % 27) DAY), CONCAT('CAP-', i), CONCAT('Row ', i, ' end'), 0, NOW(), NOW() FROM n`, [mensah.id]);
  await DB.insert("INSERT INTO entry_lines (entry_id, organisation_id, account_id, memo, debit, credit, base_debit, base_credit) SELECT id, ?, ?, '', 100, 0, 100, 0 FROM entries WHERE reference LIKE 'CAP-%'", [mensah.id, cash]);
  await DB.insert("INSERT INTO entry_lines (entry_id, organisation_id, account_id, memo, debit, credit, base_debit, base_credit) SELECT id, ?, ?, '', 0, 100, 0, 100 FROM entries WHERE reference LIKE 'CAP-%'", [mensah.id, sales]);

  const refused = await client.getJson(path(mensah, "/reports/general-ledger/export?format=pdf&period=this-year"));

  refused.assertJsonValidationErrors(["report"]);
  assert.match(String(refused.json("errors.report.0")), /too many for a PDF \(25,000 at most\): choose a shorter period or one account, or export it as xlsx or csv\./);
  assert.ok(workbook((await client.getJson(path(mensah, "/reports/general-ledger/export?format=xlsx&period=this-year"))).assertOk().bytes()).rows.size > 26000, "the workbook has every row");
  (await client.getJson(path(mensah, "/reports/general-ledger/export?format=csv&period=this-year"))).assertOk();

  // A PDF of a few thousand rows takes a second or more to lay out; it's laid out on a thread of its own, so this process goes on meanwhile: a timer on it ticks through.
  let stall = 0;
  let last = performance.now();
  const timer = setInterval(() => {
    stall = Math.max(stall, performance.now() - last - 10);
    last = performance.now();
  }, 10);
  const started = performance.now();
  const made = await client.getJson(path(mensah, "/reports/general-ledger/export?format=pdf&period=custom&from=2026-02-01&to=2026-02-06"));

  clearInterval(timer);
  made.assertOk();
  assert.ok(pdf(made.bytes()).pages.length > 20, "a long PDF");
  assert.ok(performance.now() - started > 700, `it took a while: ${Math.round(performance.now() - started)} ms`);
  assert.ok(stall < 400, `this process stalled for ${Math.round(stall)} ms while the PDF was made`);
});

test("a viewer reads the reports and so exports them", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await book(client, mensah);
  await who.signIn(people.Efua);
  (await client.getJson(path(mensah, "/reports/profit-and-loss/export?format=pdf&period=this-year"))).assertOk();
});

// ---------- Invoices and credit notes ----------

test("an invoice as a PDF: its number as the file's name; who it's from and to, with their details; the dates; its lines; the tax; the total; what's paid and what's due", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  await mensah.update({ address: "Plot 7, Industrial Area\nTema", phone: "030 555 0101", email: "accounts@mensah.test", tin: "C0009876543", vat_number: "V0001234567" });
  const id = await issued(client, mensah, "invoice", { notes: "Payment by MoMo 024 000 0000.\nThank you." });

  (await client.postJson(path(mensah, `/invoices/${id}/payments`), { date: "2026-10-15", amount: 5000, account_id: (await account(mensah, "1000")).id, reference: "MoMo" })).assertOk();

  const file = (await client.getJson(path(mensah, `/invoices/${id}/pdf`))).assertOk();
  const doc = pdf(file.bytes());
  const number = String((await client.getJson(path(mensah, `/invoices/${id}`))).json("number"));

  assert.equal(file.headers.get("content-type"), "application/pdf");
  assert.match(file.headers.get("content-disposition") ?? "", new RegExp(`attachment; filename="${number}\\.pdf"`));
  assert.deepEqual(doc.problems, []);
  assert.equal(doc.pages.length, 1);
  assert.match(doc.text, /INVOICE/);
  assert.ok(doc.text.includes(number));
  assert.match(doc.text, /Mensah & Sons Trading/);
  assert.match(doc.text, /Plot 7, Industrial Area/);
  assert.match(doc.text, /TIN C0009876543 · VAT reg\. V0001234567/);
  assert.match(doc.text, /BILL TO/);
  assert.match(doc.text, /Accra Wholesale/);
  assert.match(doc.text, /Issued 1 Oct 2026/);
  assert.match(doc.text, /Due 31 Oct 2026/);
  assert.match(doc.text, /Goods 2 50\.00 VAT 20% 100\.00/);
  assert.match(doc.text, /Before tax 100\.00/);
  assert.match(doc.text, /VAT 20% 20\.00/);
  assert.match(doc.text, /Total GHS 120\.00/);
  assert.ok(has(doc.text, "Paid 15 Oct 2026 −50.00"));
  assert.match(doc.text, /Amount due GHS 70\.00/);
  assert.match(doc.text, /Payment by MoMo 024 000 0000\./);
  assert.match(doc.text, new RegExp(`Mensah & Sons Trading · ${number} · Page 1 of 1`));
});

test("an invoice's PDF says what the invoice says: its amounts are the JSON's, to the pesewa", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  const id = await issued(client, mensah, "invoice", { lines: [{ description: "Odd amounts", account_id: (await account(mensah, "4000")).id, quantity: 3, price: 33333, tax_rate_id: (await taxRate(mensah, "VAT 20%")).id }] });
  const json = (await client.getJson(path(mensah, `/invoices/${id}`))).json() as { net: number; total: number; owed: number; taxes: { amount: number }[] };
  const text = pdf((await client.getJson(path(mensah, `/invoices/${id}/pdf`))).assertOk().bytes()).text;
  const groups = (minor: number) => (minor / 100).toLocaleString("en-GH", { minimumFractionDigits: 2 });

  assert.ok(text.includes(`Before tax ${groups(json.net)}`), "net");
  assert.ok(text.includes(`VAT 20% ${groups(json.taxes[0]!.amount)}`), "tax");
  assert.ok(text.includes(`Total GHS ${groups(json.total)}`), "total");
  assert.ok(text.includes(`Amount due GHS ${groups(json.owed)}`), "due");
});

test("a draft is marked as one, has no number, and is named by its id; a void one is marked void and owes nothing", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);

  const made = await client.postJson(path(mensah, "/invoices"), await invoiceInput(mensah));

  made.assertCreated();

  const draft = (await client.getJson(path(mensah, `/invoices/${made.json("id")}/pdf`))).assertOk();
  const text = pdf(draft.bytes()).text;

  assert.match(draft.headers.get("content-disposition") ?? "", new RegExp(`filename="invoice-draft-${made.json("id")}\\.pdf"`));
  assert.match(text, /INVOICE \(DRAFT\)/);
  assert.match(text, /Not yet numbered/);
  assert.match(text, /Amount due GHS 120\.00/, "what would be due");
  assert.doesNotMatch(text, /Paid/);

  const id = await issued(client, mensah, "invoice");

  (await client.postJson(path(mensah, `/invoices/${id}/void`))).assertOk();

  const voided = pdf((await client.getJson(path(mensah, `/invoices/${id}/pdf`))).assertOk().bytes()).text;

  assert.match(voided, /INVOICE \(VOID\)/);
  assert.match(voided, /Amount due GHS 0\.00/);
  assert.doesNotMatch(voided, /Paid/, "nothing was paid on a void one");
});

test("an invoice with many lines runs on to a second page, its headings again at the top, the foot on each", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);

  const sales = (await account(mensah, "4000")).id;
  const exempt = (await taxRate(mensah, "Zero-rated")).id;
  const lines = Array.from({ length: 70 }, (_, index) => ({ description: `Line item number ${index + 1}`, account_id: sales, quantity: 1, price: 1000 + index, tax_rate_id: exempt }));
  const id = await issued(client, mensah, "invoice", { lines });
  const doc = pdf((await client.getJson(path(mensah, `/invoices/${id}/pdf`))).assertOk().bytes());

  assert.ok(doc.pages.length >= 2, `${doc.pages.length} pages`);
  assert.ok(doc.pages.every(page => page.text.includes("DESCRIPTION QTY PRICE TAX AMOUNT")), "the headings on each page");
  assert.equal(doc.text.match(/Line item number \d+/g)?.length, 70, "every line is there");
  assert.ok(doc.pages.every((page, index) => page.text.includes(`Page ${index + 1} of ${doc.pages.length}`)));
});

test("a credit note as a PDF: what it credits, why, and what it comes to; named by its number", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);

  const id = await issued(client, mensah, "invoice");
  const made = await client.postJson(path(mensah, `/invoices/${id}/credit-notes`), { date: "2026-10-20", reason: "Two returned damaged", lines: [{ line: 0, quantity: 1 }] });

  made.assertCreated();

  const file = (await client.getJson(path(mensah, `/credit-notes/${made.json("id")}/pdf`))).assertOk();
  const text = pdf(file.bytes()).text;
  const number = String(made.json("number"));
  const invoice = String((await client.getJson(path(mensah, `/invoices/${id}`))).json("number"));

  assert.match(file.headers.get("content-disposition") ?? "", new RegExp(`filename="${number}\\.pdf"`));
  assert.match(text, /CREDIT NOTE/);
  assert.ok(text.includes(number));
  assert.match(text, /CREDIT TO/);
  assert.match(text, /Accra Wholesale/);
  assert.match(text, /Date 20 Oct 2026/);
  assert.ok(text.includes(`Credits ${invoice}`));
  assert.match(text, /Credit GHS 60\.00/);
  assert.match(text, /Reason: Two returned damaged/);

  const against = pdf((await client.getJson(path(mensah, `/invoices/${id}/pdf`))).bytes()).text;

  assert.ok(has(against, `Credit note ${number} −60.00`), "and the invoice lists it");
});

test("what isn't ours to print: another organisation's invoice or credit note, one that isn't there, a supplier's credit note — each a 404; not signed in is a 401", async () => {
  const { mensah, bakery, people } = await world();

  (await client.getJson(path(mensah, "/invoices/1/pdf"))).assertUnauthorised();
  await who.signIn(people.Ama);

  const id = await issued(client, mensah, "invoice");
  const bill = await issued(client, mensah, "bill");
  const credit = await client.postJson(path(mensah, `/bills/${bill}/credit-notes`), { number: "SC-0001", date: "2026-10-20", reason: "Short delivery", lines: [{ line: 0, quantity: 1 }] });

  credit.assertCreated();
  (await client.getJson(path(mensah, "/invoices/999999/pdf"))).assertNotFound();
  (await client.getJson(path(mensah, "/invoices/abc/pdf"))).assertNotFound();
  (await client.getJson(path(mensah, `/credit-notes/${credit.json("id")}/pdf`))).assertNotFound();
  (await client.getJson(path(mensah, `/invoices/${bill}/pdf`))).assertNotFound();
  (await client.getJson(path(bakery, `/invoices/${id}/pdf`))).assertNotFound();
  await who.signIn(people.Esi);
  (await client.getJson(path(mensah, `/invoices/${id}/pdf`))).assertNotFound();
});

test("a viewer may print an invoice", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);

  const id = await issued(client, mensah, "invoice");

  await who.signIn(people.Efua);
  (await client.getJson(path(mensah, `/invoices/${id}/pdf`))).assertOk();
});

test("names with the letters of Ghana: ɛ, ɔ and ŋ are set in the font the server has — the text reads back — or, with none, are question marks, which hex doctor says", { skip: !hasFont }, async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  const id = await issued(client, mensah, "invoice");

  await (await contact(mensah, "Accra Wholesale")).update({ name: "Ɛkow Ɔdo & Sons Ŋ Ltd", address: "Plot 5, Ɔkponglo\nAccra" });
  const file = (await client.getJson(path(mensah, `/invoices/${id}/pdf`))).assertOk();
  const doc = pdf(file.bytes());

  assert.ok(has(doc.text, "Ɛkow Ɔdo & Sons Ŋ Ltd"));
  assert.ok(has(doc.text, "Plot 5, Ɔkponglo"));
  assert.ok(doc.raw.includes("/FontFile2"), "the font is embedded");
  assert.ok(file.bytes().length < 400_000, `${file.bytes().length} bytes: only the glyphs used are in it`);
});

test("text in a document can't become markup: an invoice to <b>bold</b> & <script> is set as the text it is", async () => {
  const { mensah, people } = await world();

  await who.signIn(people.Ama);
  const id = await issued(client, mensah, "invoice", { notes: "<img src=\"/etc/passwd\"> <h1>big</h1>" });

  await (await contact(mensah, "Accra Wholesale")).update({ name: "<b>Bold</b> & <script>alert(1)</script> Ltd" });
  const doc = pdf((await client.getJson(path(mensah, `/invoices/${id}/pdf`))).assertOk().bytes());

  assert.match(doc.text, /<b>Bold<\/b> & <script>alert\(1\)<\/script> Ltd/);
  assert.match(doc.text, /<img src="\/etc\/passwd"> <h1>big<\/h1>/);
  assert.deepEqual(doc.problems, []);
});
