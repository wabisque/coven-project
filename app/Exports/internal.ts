import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { config, Pdf } from "@hex-js/hex";
import type { PdfDocument } from "@hex-js/hex";
import AccountTypes from "#app/Support/AccountTypes";

// ---------- What a report is when it leaves (P7), as the browser's src/exports/sheet.ts has it ----------

export type SheetCell = string | number | null;

export interface SheetRow {
  kind: "heading" | "row" | "total";
  cells: readonly SheetCell[];
}

// A report as a file is made of: its title, what it covers, its file's name, its currency, its columns and its rows — text in some cells, amounts (in minor units) in others.
export interface ReportSheet {
  title: string;
  subtitle: string;
  filename: string;
  currency: string;
  columns: readonly string[];
  rows: readonly SheetRow[];
}

// What the report endpoints answer (Statements, CashFlow, VatSummary, the ageing), as the sheets read them.
export interface Column {
  from: string | null;
  to: string;
}

export interface StatementRowData {
  account_id: number | null;
  code: string | null;
  name: string;
  amounts: readonly number[];
}

export interface StatementSectionData {
  label: string;
  groups: readonly { label: string; rows: readonly StatementRowData[]; totals: readonly number[] }[];
  totals: readonly number[];
}

// One row of a statement as it's shown: a type's or a sub-type's heading, an account, a subtotal, a section's total or a grand total.
export interface StatementLine {
  kind: "type" | "subtype" | "account" | "subtotal" | "total" | "grand";
  label: string;
  code: string | null;
  amounts: readonly number[];
}

export interface Ageing {
  not_due: number;
  up_to_30: number;
  up_to_60: number;
  up_to_90: number;
  over_90: number;
  total: number;
}

export const BRACKETS: readonly { part: keyof Ageing; label: string }[] = [
  { part: "not_due", label: "Not yet due" },
  { part: "up_to_30", label: "1–30 days" },
  { part: "up_to_60", label: "31–60 days" },
  { part: "up_to_90", label: "61–90 days" },
  { part: "over_90", label: "Over 90 days" },
];

// The pages' switches, in the query as `summary=1` and `zeros=1`.
// ---------- What each report's endpoint answers, as the sheets read it ----------

export interface Switches {
  summary: boolean;
  zeros: boolean;
}

export interface ProfitAndLossData {
  currency: string;
  columns: readonly Column[];
  income: StatementSectionData;
  cost_of_sales: StatementSectionData;
  expenses: StatementSectionData;
  gross_profit: readonly number[];
  net_profit: readonly number[];
  recorded: boolean;
}

export interface BalanceSheetData {
  currency: string;
  columns: readonly Column[];
  assets: StatementSectionData;
  liabilities: StatementSectionData;
  equity: StatementSectionData;
  liabilities_and_equity: readonly number[];
  recorded: boolean;
}

export interface CashFlowData {
  currency: string;
  columns: readonly Column[];
  start: readonly number[];
  operating: { rows: readonly { code: string | null; name: string; amounts: readonly number[] }[]; totals: readonly number[] };
  investing: CashFlowData["operating"];
  financing: CashFlowData["operating"];
  net_change: readonly number[];
  exchange: readonly number[];
  end: readonly number[];
  recorded: boolean;
}

export interface TrialBalanceData {
  currency: string;
  columns: readonly Column[];
  rows: readonly { code: string | null; name: string; type: string; sub_type: string; debit: readonly number[]; credit: readonly number[] }[];
  totals: { debit: readonly number[]; credit: readonly number[] };
  recorded: boolean;
}

export interface GeneralLedgerData {
  currency: string;
  columns: readonly Column[];
  accounts: readonly { code: string | null; name: string; currency: string; opening: number; closing: number; debit: number; credit: number; lines: readonly { date: string; reference: string; description: string; memo: string; debit: number; credit: number; balance: number }[] }[];
  recorded: boolean;
}

export interface VatSummaryData {
  currency: string;
  columns: readonly Column[];
  rows: readonly { code: string | null; name: string; collected: readonly number[]; paid: readonly number[]; net: readonly number[] }[];
  totals: { collected: readonly number[]; paid: readonly number[]; net: readonly number[] };
  recorded: boolean;
}

export interface AgeingData {
  currency: string;
  side: string;
  as_at: string;
  rows: readonly { name: string; ageing: Ageing }[];
  totals: Ageing;
  recorded: boolean;
}

// ---------- An invoice or credit note as it's printed (I9), as the browser's src/shared/printed.ts has it ----------

export interface PrintedFact {
  label: string;
  value: string;
  strong: boolean;
}

export interface PrintedLine {
  description: string;
  quantity: string;
  price: string;
  tax: string;
  amount: string;
}

// A row of what it adds up to: a plain one, the total (a rule above), or what's due (bold, a rule above).
export interface PrintedTotal {
  label: string;
  value: string;
  kind: "row" | "total" | "due";
}

export interface PrintedDocument {
  title: string;
  number: string;
  from: readonly string[];
  toHeading: string;
  to: readonly string[];
  facts: readonly PrintedFact[];
  lines: readonly PrintedLine[];
  totals: readonly PrintedTotal[];
  notes: string;
  foot: string;
  fileName: string;
}

// Who a document is from or to, as the parties endpoint answers.
export interface Party {
  name: string;
  address: string;
  phone: string;
  email: string;
  tin: string;
  vat_number: string;
}

// What a document's lines and totals are, as the invoice and credit note views answer.
export interface DocumentFigures {
  lines: readonly { description: string; quantity: number; price: number; tax_rate_id: number | null }[];
  prices_include_tax: boolean;
  net: number;
  taxes: readonly { name: string; amount: number }[];
  total: number;
}

// What the invoice and credit note views answer, as the printed form reads them.
export interface InvoiceView extends DocumentFigures {
  id: number;
  number: string | null;
  status: string;
  date: string;
  due_date: string;
  notes: string;
  owed: number;
  payments: readonly { date: string; amount: number }[];
  credits: readonly { number: string; total: number }[];
}

export interface CreditNoteView extends DocumentFigures {
  number: string;
  status: string;
  date: string;
  invoice_number: string;
  reason: string;
}

// ---------- Words and figures, as the pages write them (src/utilities/format.ts) ----------

const NAMES: Readonly<Record<string, string>> = { GHS: "Ghanaian cedi", NGN: "Nigerian naira", USD: "US dollar", EUR: "Euro", GBP: "Pound sterling" };

function currencyFormat(currency: string) {
  return new Intl.NumberFormat("en-GH", { style: "currency", currency, currencyDisplay: "narrowSymbol" });
}

export function minorDigits(currency: string): number {
  return currencyFormat(currency).resolvedOptions().maximumFractionDigits ?? 2;
}

export function currencySymbol(currency: string): string {
  return currencyFormat(currency).formatToParts(0).find(part => part.type == "currency")?.value ?? currency;
}

// "Ghanaian cedi (₵)", as the report's subtitle says it.
export function currencyName(currency: string): string {
  return `${NAMES[currency] ?? currency} (${currencySymbol(currency)})`;
}

// An amount in the main unit with its thousands separators: 1,250.50.
export function amountText(amount: number, currency: string): string {
  const digits = minorDigits(currency);

  return new Intl.NumberFormat("en-GH", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount / 10 ** digits);
}

// An amount as a report writes it: a negative in brackets.
export function reportAmount(amount: number, currency: string): string {
  const text = amountText(Math.abs(amount), currency);

  return amount < 0 ? `(${text})` : text;
}

// An amount as a spreadsheet reads it: in the main unit, no grouping, a minus for a negative ("-1250.50").
export function plainAmount(amount: number, currency: string): string {
  const places = minorDigits(currency);

  return (amount / 10 ** places).toFixed(places);
}

export function quantityText(quantity: number): string {
  return new Intl.NumberFormat("en-GH", { maximumFractionDigits: 3 }).format(quantity);
}

export function fullDate(date: string): string {
  return new Intl.DateTimeFormat("en-GH", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

function shortDate(date: string): string {
  return new Intl.DateTimeFormat("en-GH", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

export function percentChange(now: number, then: number): string {
  if(!then)
    return "—";

  const percent = (now - then) / Math.abs(then) * 100;

  return `${percent < 0 ? "−" : "+"}${Math.abs(percent).toFixed(1)}%`;
}

// A period or a day as the reports name it: "Oct 2026", "2026", "1 Oct – 15 Nov 2026".
export function rangeLabel(from: string | null, to: string): string {
  if(!from)
    return fullDate(to);

  const start = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  const lastOfMonth = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate() == end.getUTCDate();

  if(start.getUTCDate() == 1 && lastOfMonth && start.getUTCFullYear() == end.getUTCFullYear()) {
    if(start.getUTCMonth() == end.getUTCMonth())
      return new Intl.DateTimeFormat("en-GH", { month: "short", year: "numeric", timeZone: "UTC" }).format(start);

    if(start.getUTCMonth() == 0 && end.getUTCMonth() == 11)
      return String(start.getUTCFullYear());
  }

  return `${start.getUTCFullYear() == end.getUTCFullYear() ? shortDate(from) : fullDate(from)} – ${fullDate(to)}`;
}

// A file's name from a report's name and what it covers: "profit-and-loss-2026-10-01-to-2026-10-31".
export function fileName(...parts: readonly string[]): string {
  return parts.map(part => part.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")).filter(Boolean).join("-");
}

// ---------- A statement's rows (P5), as the browser's src/shared/reports.ts makes them ----------

export function lineOf(label: string, amounts: readonly number[], kind: StatementLine["kind"]): StatementLine {
  return { kind, label, code: null, amounts };
}

// A section's rows: its heading; each sub-type's heading, accounts and subtotal — or, with Summary, its subtotal alone; and its total. Accounts with nothing in any column are left out
// unless `zeros`, and so is a sub-type with nothing left. A sub-type of one row named as it is, or a section of one sub-type named as it is, shows its rows without a heading or subtotal.
export function sectionLines(section: StatementSectionData, options: { summary: boolean; zeros: boolean }): StatementLine[] {
  const lines: StatementLine[] = [lineOf(section.label, [], "type")];
  const lone = section.groups.length == 1 && section.groups[0]?.label == section.label;

  for(const group of section.groups) {
    const shown = group.rows.filter(row => options.zeros || row.amounts.some(Boolean));

    if(!shown.length)
      continue;

    const plain = lone || (group.rows.length == 1 && group.rows[0]?.name == group.label);

    if(options.summary && !lone) {
      lines.push(lineOf(group.label, group.totals, "subtotal"));

      continue;
    }

    if(!plain)
      lines.push(lineOf(group.label, [], "subtype"));

    for(const row of shown)
      lines.push({ kind: "account", label: row.name, code: row.code, amounts: row.amounts });

    if(!plain)
      lines.push(lineOf(`Total ${group.label.toLowerCase()}`, group.totals, "subtotal"));
  }

  lines.push(lineOf(`Total ${section.label.toLowerCase()}`, section.totals, "total"));

  return lines;
}

// The order a trial balance lists the types of account in.
export const TYPE_ORDER: readonly string[] = AccountTypes.order;

// What a worker is asked to make of a sheet (H45): the format, the sheet, who it's for, the footer a PDF carries and where the fonts are.
export interface ReportFileTask {
  format: "csv" | "xlsx" | "pdf";
  sheet: ReportSheet;
  author: string;
  foot: string;
  fonts: FontFiles | null;
}

// ---------- PDFs ----------

const BOLD_NAMES: readonly [string, string][] = [["DejaVuSans.ttf", "DejaVuSans-Bold.ttf"], ["NotoSans-Regular.ttf", "NotoSans-Bold.ttf"]];

// Where the fonts are: the regular one's file and the bold one's, or none. A worker reads the files itself, so it needs no `config()`.
export interface FontFiles {
  regular: string;
  bold: string | null;
}

// What the fonts are, found once.
let found: FontFiles | null | undefined;

export function pdfFontFiles(): FontFiles | null {
  if(found !== undefined)
    return found;

  const given = config("pdf.font");
  const regular = [typeof given == "string" && given ? given : null, ...config("pdf.candidates")].find(path => path !== null && existsSync(path));

  if(!regular)
    return found = null;

  const boldGiven = config("pdf.fontBold");
  const sibling = BOLD_NAMES.map(([plain, bold]) => regular.endsWith(plain) ? join(dirname(regular), bold) : null).find(path => path !== null);
  const bold = [typeof boldGiven == "string" && boldGiven ? boldGiven : null, sibling].find(path => path && existsSync(path));

  return found = { regular, bold: bold ?? null };
}

// The fonts' bytes, or none.
export function pdfFonts(): { regular: Buffer; bold: Buffer | null } | null {
  const files = pdfFontFiles();

  return files && { regular: readFileSync(files.regular), bold: files.bold ? readFileSync(files.bold) : null };
}

// A document that can set the letters of Ghana's names: Helvetica for what it has, the font above for what it lacks (`files` says where, in a worker that has no config). With no font found, those letters are question marks —
// `hex doctor` says so, and `deploy/README.md` says what to install.
export function pdfDocument(options: Parameters<typeof Pdf.document>[0], files: FontFiles | null = pdfFontFiles()): PdfDocument {
  const document = Pdf.document(options);

  if(files)
    document.registerFont("Fallback", { regular: readFileSync(files.regular), ...files.bold ? { bold: readFileSync(files.bold) } : {} }, { fallback: true });

  return document;
}

// Text as HTML: the five characters that mean something in it, escaped.
export function html(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
