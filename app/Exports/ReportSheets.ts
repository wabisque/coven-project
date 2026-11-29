import type { Ageing, AgeingData, BalanceSheetData, CashFlowData, Column, GeneralLedgerData, ProfitAndLossData, ReportSheet, SheetRow, StatementLine, Switches, TrialBalanceData, VatSummaryData } from "#app/Exports/internal";
import { BRACKETS, currencyName, fileName, lineOf, percentChange, rangeLabel, sectionLines, TYPE_ORDER } from "#app/Exports/internal";

// What each report is as a file (P7), made from what the report's own endpoint answers — so a file and the page can't disagree — and laid out as the browser's Export menu lays it out
// (src/shared/reports.ts and the report views): a statement's code, name, a column for each period and the change; a trial balance's debit and credit for each day; the general ledger's
// every line; the VAT summary; the ageing. `summary` and `zeros` are the pages' switches, and apply the same way. Each gives back null for a report with nothing recorded in it.
export default class ReportSheets {
  // Income, cost of sales and gross profit, expenses and net profit.
  static profitAndLoss(organisation: string, data: ProfitAndLossData, options: Switches): ReportSheet | null {
    const first = data.columns[0];

    if(!data.recorded || !first)
      return null;

    return ReportSheets.statement({ title: "Profit and loss", subtitle: `${organisation} · ${rangeLabel(first.from, first.to)} · in ${currencyName(data.currency)}`, filename: fileName("profit and loss", first.from ?? "", "to", first.to), currency: data.currency }, data.columns, [
      ...sectionLines(data.income, options),
      ...sectionLines(data.cost_of_sales, options),
      lineOf("Gross profit", data.gross_profit, "total"),
      ...sectionLines(data.expenses, options),
      lineOf("Net profit", data.net_profit, "grand"),
    ]);
  }

  static balanceSheet(organisation: string, data: BalanceSheetData, options: Switches): ReportSheet | null {
    const day = data.columns[0]?.to ?? "";

    if(!data.recorded || !day)
      return null;

    return ReportSheets.statement({ title: "Balance sheet", subtitle: `${organisation} · as at ${rangeLabel(null, day)} · in ${currencyName(data.currency)}`, filename: fileName("balance sheet", day), currency: data.currency }, data.columns, [
      ...sectionLines(data.assets, options),
      ...sectionLines(data.liabilities, options),
      ...sectionLines(data.equity, options),
      lineOf("Total liabilities and equity", data.liabilities_and_equity, "grand"),
    ]);
  }

  // Cash in and out by what it was for; with Summary only each class's net.
  static cashFlow(organisation: string, data: CashFlowData, options: Switches): ReportSheet | null {
    const first = data.columns[0];

    if(!data.recorded || !first)
      return null;

    const section = (label: string, part: CashFlowData["operating"]): StatementLine[] => [
      lineOf(`${label} activities`, [], "type"),
      ...options.summary ? [] : part.rows.map((row): StatementLine => ({ kind: "account", label: row.name, code: row.code, amounts: row.amounts })),
      lineOf(`Net cash from ${label.toLowerCase()} activities`, part.totals, "total"),
    ];

    return ReportSheets.statement({ title: "Cash flow", subtitle: `${organisation} · ${rangeLabel(first.from, first.to)} · in ${currencyName(data.currency)}`, filename: fileName("cash flow", first.from ?? "", "to", first.to), currency: data.currency }, data.columns, [
      lineOf("Cash and bank at the start", data.start, "subtotal"),
      ...section("Operating", data.operating),
      ...section("Investing", data.investing),
      ...section("Financing", data.financing),
      lineOf("Net change in cash and bank", data.net_change, "total"),
      ...data.exchange.some(Boolean) ? [lineOf("Effect of exchange rates on cash", data.exchange, "account")] : [],
      lineOf("Cash and bank at the end", data.end, "grand"),
    ], "Cash paid to or received from");
  }

  // Each account's balance as a debit or a credit, on each day; with Summary each sub-type's accounts netted into one.
  static trialBalance(organisation: string, data: TrialBalanceData, options: Switches): ReportSheet | null {
    const day = data.columns[0]?.to ?? "";

    if(!data.recorded || !day)
      return null;

    const width = data.columns.length;
    const shown = data.rows.filter(row => options.zeros || [...row.debit, ...row.credit].some(Boolean));
    const rows = options.summary
      ? TYPE_ORDER.flatMap(type => [...new Set(shown.filter(row => row.type == type).map(row => row.sub_type))].map(subType => {
        const net = Array.from({ length: width }, (_, column) => shown.filter(row => row.type == type && row.sub_type == subType).reduce((sum, row) => sum + (row.debit[column] ?? 0) - (row.credit[column] ?? 0), 0));

        return { code: null, name: subType, debit: net.map(value => Math.max(value, 0)), credit: net.map(value => Math.max(-value, 0)) };
      }))
      : shown;
    const labels = data.columns.map((column, index) => index ? ` ${rangeLabel(column.from, column.to)}` : "");
    const lines: SheetRow[] = rows.map(row => ({ kind: "row", cells: [row.code ?? "", row.name, ...row.debit.flatMap((debit, column) => [debit || null, row.credit[column] || null])] }));

    lines.push({ kind: "total", cells: ["", "Totals", ...data.totals.debit.flatMap((debit, column) => [debit, data.totals.credit[column] ?? 0])] });

    return {
      title: "Trial balance",
      subtitle: `${organisation} · as at ${rangeLabel(null, day)} · in ${currencyName(data.currency)}`,
      filename: fileName("trial balance", day),
      currency: data.currency,
      columns: [options.summary ? "" : "Code", options.summary ? "Sub-type" : "Account", ...labels.flatMap(label => [`Debit${label ? "," + label : ""}`, `Credit${label ? "," + label : ""}`])],
      rows: lines,
    };
  }

  // Every account with a balance or lines in the period, its lines oldest first, each in its own currency.
  static generalLedger(organisation: string, data: GeneralLedgerData): ReportSheet | null {
    const range = data.columns[0];

    if(!range || !(data.recorded || data.accounts.length))
      return null;

    const opening = range.from ? `Opening balance, ${rangeLabel(null, range.from)}` : "Opening balance";
    const closing = `Closing balance, ${rangeLabel(null, range.to)}`;
    const rows: SheetRow[] = data.accounts.flatMap((account): SheetRow[] => [
      { kind: "heading", cells: [account.code ?? "", `${account.name}${account.currency != data.currency ? ` (in ${account.currency})` : ""}`] },
      { kind: "row", cells: ["", "", "", "", opening, "", null, null, account.opening] },
      ...account.lines.map((line): SheetRow => ({ kind: "row", cells: ["", "", line.date, line.reference, line.description, line.memo, line.debit || null, line.credit || null, line.balance] })),
      { kind: "total", cells: ["", "", "", "", closing, "", account.debit, account.credit, account.closing] },
    ]);

    return {
      title: "General ledger",
      subtitle: `${organisation} · ${rangeLabel(range.from, range.to)} · each account in its own currency`,
      filename: fileName("general ledger", range.from ?? "", "to", range.to),
      currency: data.currency,
      columns: ["Code", "Account", "Date", "Reference", "Description", "Memo", "Debit", "Credit", "Balance"],
      rows,
    };
  }

  // The tax collected and paid on each tax account, and what's left to pay or reclaim.
  static vatSummary(organisation: string, data: VatSummaryData): ReportSheet | null {
    const first = data.columns[0];

    if(!data.recorded || !first || !data.rows.length)
      return null;

    const net = data.totals.net[0] ?? 0;
    const rows: SheetRow[] = data.rows.map(row => ({ kind: "row", cells: [row.code ?? "", row.name, row.collected[0] ?? 0, row.paid[0] ?? 0, ...row.net] }));

    rows.push({ kind: "total", cells: ["", net < 0 ? "To reclaim" : "To pay", data.totals.collected[0] ?? 0, data.totals.paid[0] ?? 0, ...data.totals.net] });

    return {
      title: "VAT summary",
      subtitle: `${organisation} · ${rangeLabel(first.from, first.to)} · in ${currencyName(data.currency)}`,
      filename: fileName("vat summary", first.from ?? "", "to", first.to),
      currency: data.currency,
      columns: ["Code", "Tax account", "Collected", "Paid", "Net", ...data.columns.slice(1).map(column => `Net, ${rangeLabel(column.from, column.to)}`)],
      rows,
    };
  }

  // What's owed to the business, or by it, contact by contact, by how overdue.
  static ageing(organisation: string, data: AgeingData): ReportSheet | null {
    if(!data.recorded || !data.rows.length)
      return null;

    const title = data.side == "Payables" ? "Aged payables" : "Aged receivables";
    const amounts = (ageing: Ageing) => [...BRACKETS.map(({ part }) => ageing[part]), ageing.total];
    const rows: SheetRow[] = data.rows.map(row => ({ kind: "row", cells: [row.name, ...amounts(row.ageing)] }));

    rows.push({ kind: "total", cells: ["Totals", ...amounts(data.totals)] });

    return {
      title,
      subtitle: `${organisation} · as at ${rangeLabel(null, data.as_at)} · in ${currencyName(data.currency)}`,
      filename: fileName(title, data.as_at),
      currency: data.currency,
      columns: [data.side == "Payables" ? "Supplier" : "Customer", ...BRACKETS.map(({ label }) => label), "Total"],
      rows,
    };
  }

  // A statement's sheet: Code, the heading, a column per period and Change when compared; headings as headings, accounts as rows, subtotals and totals as totals.
  private static statement(info: Omit<ReportSheet, "columns" | "rows">, columns: readonly Column[], lines: readonly StatementLine[], heading = "Account"): ReportSheet {
    const compared = columns.length > 1;

    return {
      ...info,
      columns: ["Code", heading, ...columns.map(column => rangeLabel(column.from, column.to)), ...compared ? ["Change"] : []],
      rows: lines.map((line): SheetRow => line.kind == "type" || line.kind == "subtype"
        ? { kind: "heading", cells: ["", line.label] }
        : { kind: line.kind == "account" ? "row" : "total", cells: [line.code ?? "", line.label, ...line.amounts, ...compared ? [percentChange(line.amounts[0] ?? 0, line.amounts[1] ?? 0)] : []] }),
    };
  }
}
