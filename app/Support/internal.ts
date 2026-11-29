import { ValidationError } from "@hex-js/hex";
import type Account from "#app/Models/Account";
import type Membership from "#app/Models/Membership";
import type Contact from "#app/Models/Contact";
import CreditNote from "#app/Models/CreditNote";
import CreditNoteLine from "#app/Models/CreditNoteLine";
import type Document from "#app/Models/Document";
import type DocumentLine from "#app/Models/DocumentLine";
import type User from "#app/Models/User";

// A role in an organisation (S5).
export type Role = Membership["role"];

// What a role may do (S5): `manage-members` is the members' and invitations' calls (S9, S10), `transfer-ownership`
// the owner's hand-over, `manage-organisation` its settings and books' (S7, S8, S14), `record` the books' entries.
export type Ability = "manage-members" | "transfer-ownership" | "manage-organisation" | "record";

// An account's type (G1) and the class its cash falls in on the cash flow statement (P11).
export type AccountType = Account["type"];
export type CashFlowClass = NonNullable<Account["cash_flow"]>;

// What a journal form sends for one line of an entry (T1–T4): its account, a debit or a credit in that account's own
// currency's minor units, a memo, and — for a line on a Receivables or Payables account (K4) — its contact and, for a
// charge, the day it's due.
export interface EntryLineInput {
  account_id: number | null;
  memo: string;
  debit: number;
  credit: number;
  contact_id: number | null;
  due_date: string | null;
}

// What it sends for an entry: its day, reference and description, the rate — base currency per unit of the one other
// currency its lines may be in (T4) — and its lines.
export interface EntryInput {
  date: string;
  reference: string;
  description: string;
  rate: number | null;
  lines: readonly EntryLineInput[];
}

// A line as it's kept: its account, debit and credit in that account's currency, the same in the base currency, and
// who it names.
export interface CheckedLine {
  account_id: number;
  memo: string;
  debit: number;
  credit: number;
  base_debit: number;
  base_credit: number;
  contact_id: number | null;
  due_date: string | null;
}

// An entry as it's kept, checked.
export interface CheckedEntry {
  date: string;
  reference: string;
  description: string;
  rate: number | null;
  lines: CheckedLine[];
}

// What Opening balances sends for each account (T9, K6): its balance on the day the books start, in its own currency,
// positive on its type's normal side; for a Receivables or Payables account, split by who owes it or is owed it.
export interface OpeningInput {
  date: string;
  amounts: readonly { account_id: number; amount: number; parties: readonly { contact_id: number; amount: number; due_date: string }[] }[];
  rates: Readonly<Record<string, number>>;
}

// What a report covers (P3): a preset period, following the fiscal year, or a custom one (`from`–`to`); and what it's
// compared with (P4): nothing, the period (or a month) before, or the same period (or day) last year.
export type ReportPeriod = "this-month" | "last-month" | "this-quarter" | "last-quarter" | "this-year" | "last-year" | "year-to-date" | "custom";
export type ReportCompare = "none" | "previous" | "year";

// A report's column: the dates it covers (`from` null for a balance on a day), the first the one asked for, the second, if
// any, what it's compared with.
export interface ReportColumn {
  from: string | null;
  to: string;
}

// A statement's accounts (P5): by type (a section), then sub-type (a group), each account's amount in each column,
// positive on its type's normal side (G8), in the base currency's minor units. A row with no account (`account_id` null)
// is worked out: current year earnings, an unrealised exchange gain.
export interface StatementRow {
  account_id: number | null;
  code: string | null;
  name: string;
  amounts: number[];
}

export interface StatementGroup {
  label: string;
  rows: StatementRow[];
  totals: number[];
}

export interface StatementSection {
  label: string;
  groups: StatementGroup[];
  totals: number[];
}

// What's owed on one side of the books (P13): not yet due, 1–30, 31–60, 61–90 and over 90 days overdue, and the total, in
// the base currency's minor units. Credit left over (paid more than charged) counts as not yet due.
export interface Ageing {
  not_due: number;
  up_to_30: number;
  up_to_60: number;
  up_to_90: number;
  over_90: number;
  total: number;
}

// A line on a contact's side, as their page lists it (K2): a charge, with its due date, or a payment, and the balance after.
export interface ContactLine {
  entry_id: number;
  date: string;
  reference: string;
  description: string;
  account: string;
  due_date: string | null;
  charged: number;
  paid: number;
  balance: number;
}

// A side of the books a contact can be owed on (K1): Receivables, what they owe; Payables, what's owed them.
export type PartySide = "Receivables" | "Payables";

// A contact's side as it settles: its charges with what's left of each, its lines oldest first, its balance and any credit
// left over.
export interface Settled {
  charges: { entry_id: number; document_id: number | null; amount: number; due_date: string; left: number }[];
  lines: ContactLine[];
  balance: number;
  credit: number;
}

// Whether a document is an invoice the organisation issues to a customer, or a bill a supplier sends it (I1).
export type DocumentKind = "invoice" | "bill";

// What the invoice or bill form sends for one line (I2), as typed: its account, a quantity and a price in minor units, and
// its tax rate.
export interface DocumentLineInput {
  description: string;
  account_id: number | null;
  quantity: number;
  price: number;
  tax_rate_id: number | null;
}

// What it sends for a document: its customer or supplier, its day and due day, whether its prices include tax, its lines and
// notes; a bill also the supplier's own number for it (I8).
export interface DocumentInput {
  contact_id: number | null;
  date: string;
  due_date: string;
  prices_include_tax: boolean;
  lines: readonly DocumentLineInput[];
  notes: string;
  number: string | null;
}

// A document's lines as they're kept, checked.
export interface CheckedDocument {
  contact_id: number;
  date: string;
  due_date: string;
  prices_include_tax: boolean;
  notes: string;
  lines: { description: string; account_id: number; quantity: number; price: number; tax_rate_id: number }[];
}

// What a document adds up to (I3): each line's amount before tax and its tax, the tax by rate in the order the rates first
// appear, and the totals, in the base currency's minor units.
export interface DocumentTotals {
  lines: { net: number; tax: number }[];
  taxes: { tax_rate_id: number; name: string; amount: number }[];
  net: number;
  total: number;
}

// What Record payment sends (I7): the day, the amount in the base currency's minor units, the cash or bank account, and an
// optional reference of its own (a transfer or MoMo ID).
export interface PaymentInput {
  date: string;
  amount: number;
  account_id: number | null;
  reference: string;
}

// What Credit this invoice sends (I1): the day, why (printed on it), and how much of each line's quantity — a line by its
// place on the document; a supplier's credit note also has their own number.
export interface CreditNoteInput {
  date: string;
  reason: string;
  lines: readonly { line: number; quantity: number }[];
  number: string | null;
}

// Ledger's account types and their sub-types (G1): a fixed list, as src/shared/accounts.ts has it in Ledger's front
// end, and the rules that hang on them — which may have a currency of their own (G7), where their cash goes in the
// cash flow statement (P11).
export const TYPES = {
  asset: { subTypes: ["Cash and bank", "Receivables", "Inventory", "Fixed assets", "Other assets"], foreignCurrency: true },
  liability: { subTypes: ["Payables", "Credit card", "Tax", "Loans", "Other liabilities"], foreignCurrency: true },
  equity: { subTypes: ["Owner's equity", "Retained earnings", "Other equity"], foreignCurrency: false },
  income: { subTypes: ["Operating income", "Other income"], foreignCurrency: false },
  expense: { subTypes: ["Cost of sales", "Operating expenses", "Other expenses"], foreignCurrency: false },
} as const satisfies Record<AccountType, { subTypes: readonly string[]; foreignCurrency: boolean }>;

export type Row = readonly [code: string, name: string, type: AccountType, subType: string, extra?: { description?: string; system?: boolean; archived?: boolean; currency?: string }];

// The small-business chart a new organisation starts from (G10), numbered by type (G2): the stub's template, whose
// sample extras — a dollar account and an archived van — only the sample books have. Ledger uses the `system`
// accounts itself: receivables and payables for invoices and bills (I), retained earnings for the year's close (P9),
// opening balance equity for the opening balances (T9).
export const ROWS: readonly Row[] = [
  ["1000", "Cash on hand", "asset", "Cash and bank"],
  ["1010", "GCB current account", "asset", "Cash and bank", { description: "Main operating account. Card and transfer sales land here." }],
  ["1020", "MTN Mobile Money", "asset", "Cash and bank"],
  ["1030", "Ecobank USD account", "asset", "Cash and bank", { currency: "USD" }],
  ["1100", "Accounts receivable", "asset", "Receivables", { system: true }],
  ["1200", "Inventory", "asset", "Inventory"],
  ["1500", "Equipment", "asset", "Fixed assets"],
  ["1510", "Furniture and fittings", "asset", "Fixed assets", { description: "Shop counters, shelving and office furniture." }],
  ["1520", "Delivery van (sold)", "asset", "Fixed assets", { archived: true }],
  ["2000", "Accounts payable", "liability", "Payables", { system: true }],
  ["2100", "VAT payable", "liability", "Tax"],
  ["2110", "PAYE and SSNIT payable", "liability", "Tax"],
  ["2500", "Bank loan", "liability", "Loans"],
  ["3000", "Owner's equity", "equity", "Owner's equity"],
  ["3100", "Retained earnings", "equity", "Retained earnings", { system: true }],
  ["3900", "Opening balance equity", "equity", "Other equity", { system: true }],
  ["4000", "Sales", "income", "Operating income"],
  ["4100", "Service income", "income", "Operating income"],
  ["4900", "Other income", "income", "Other income"],
  ["5000", "Cost of goods sold", "expense", "Cost of sales"],
  ["6000", "Rent", "expense", "Operating expenses"],
  ["6010", "Salaries and wages", "expense", "Operating expenses"],
  ["6020", "Utilities", "expense", "Operating expenses"],
  ["6030", "Transport and fuel", "expense", "Operating expenses"],
  ["6040", "Telephone and internet", "expense", "Operating expenses"],
  ["6050", "Bank and mobile money fees", "expense", "Operating expenses"],
  ["6060", "Office supplies", "expense", "Operating expenses"],
  ["6070", "Repairs and maintenance", "expense", "Operating expenses"],
  ["6900", "Other expenses", "expense", "Other expenses"],
];

export type CreditNoteShow = "all" | "issued" | "void";

export type CreditNoteLoaded = CreditNote & { readonly lines: readonly CreditNoteLine[]; readonly document: Document | null; readonly contact: Contact | null };

export function capital(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

export function invalid(field: string, message: string) {
  return new ValidationError({ [field]: [message] });
}

// What sets a bill apart from an invoice (I1; the stub's DOCUMENT_SIDES): who it's with, which accounts its lines go on,
// which side of the books its total goes on, and the words its refusals use for it.
export interface DocumentSide {
  // The contact it's with, and the kind of contact that can't be it.
  party: string;
  notParty: "customer" | "supplier";
  // The sub-type its total goes on, and whether its total is a debit there (an invoice's is).
  partySubType: "Receivables" | "Payables";
  debitsParty: boolean;
  // Which accounts its lines can go on, and what to call them.
  lineAccounts: (account: Pick<Account, "type" | "sub_type">) => boolean;
  lineAccountsName: string;
  // Its name, and what putting it in the books is called.
  noun: string;
  nouns: string;
  issue: string;
  issued: string;
  // Its entry's description, a payment's, and a credit note's, each naming the contact.
  description: (name: string) => string;
  paymentDescription: (name: string) => string;
  creditDescription: (name: string) => string;
  // Which way a payment goes from the cash or bank account.
  paidInto: string;
}

export const SIDES: Record<DocumentKind, DocumentSide> = {
  invoice: {
    party: "customer",
    notParty: "supplier",
    partySubType: "Receivables",
    debitsParty: true,
    lineAccounts: (account) => account.type == "income",
    lineAccountsName: "an income account",
    noun: "invoice",
    nouns: "invoices",
    issue: "issue",
    issued: "issued",
    description: (name) => `Invoice to ${name}`,
    paymentDescription: (name) => `Payment from ${name}`,
    creditDescription: (name) => `Credit note to ${name}`,
    paidInto: "went into",
  },
  bill: {
    party: "supplier",
    notParty: "customer",
    partySubType: "Payables",
    debitsParty: false,
    // What's bought: expenses, and assets other than money and what customers owe (stock, equipment).
    lineAccounts: (account) => account.type == "expense" || (account.type == "asset" && account.sub_type != "Cash and bank" && account.sub_type != "Receivables"),
    lineAccountsName: "an expense or asset account",
    noun: "bill",
    nouns: "bills",
    issue: "enter",
    issued: "entered",
    description: (name) => `Bill from ${name}`,
    paymentDescription: (name) => `Payment to ${name}`,
    creditDescription: (name) => `Credit note from ${name}`,
    paidInto: "was paid from",
  },
};

// Where a document is (I6, I7): a draft isn't in the books; an issued one awaits payment, is part paid or paid, or is
// overdue — something owed past its due date; one whose credit notes credit all of it is credited (I1).
export type DocumentStatus = "draft" | "issued" | "part_paid" | "paid" | "credited" | "overdue" | "void";

// The largest amount a line may hold, in minor units: far past what a business records, far under what a number holds.
export const MOST_AMOUNT = 1e12;

// A payment as a document lists it (I7): its entry (and that entry's reference), when it was paid, how much, the cash or bank
// account it went into, its own reference, and who recorded it.
export interface Payment {
  entry_id: number;
  entry_reference: string;
  date: string;
  amount: number;
  account_id: number;
  account_name: string;
  reference: string;
  recorded_by: string;
}

export const DAY = 24 * 60 * 60 * 1000;

// Ledger's roles, fixed in code (S5, H25): each ability and the roles that have it. Policies ask it, and nothing
// else says who may do what.
export const HAVING: Readonly<Record<Ability, readonly Role[]>> = {
  "manage-members": ["owner", "admin"],
  "transfer-ownership": ["owner"],
  "manage-organisation": ["owner", "admin"],
  // Everyone but viewers.
  record: ["owner", "admin", "accountant"],
};

// A contact's charges' `left`, by entry, once it's been asked for (Settlement.left()).
export const INDEXES = new WeakMap<Settled["charges"], ReadonlyMap<number, number>>();

export type LineRow = {
  contact_id: number;
  entry_id: number;
  date: string;
  reference: string;
  description: string;
  account: string;
  due_date: string | null;
  base_debit: number;
  base_credit: number;
  source_type: string | null;
  source_id: number | null;
};

// The sample books' customers and suppliers (the stub's sample.ts), for the established organisation.
export const CONTACTS = [
  { name: "Accra Wholesale", kind: "customer", email: "accounts@accrawholesale.test", phone: "030 555 0101", address: "Makola Market, Accra", tin: "C0004417721", terms: 30, notes: "" },
  { name: "Adom Traders", kind: "both", email: "adom@traders.test", phone: "020 555 0110", address: "", tin: "", terms: 30, notes: "Buys our seconds, and sells us packaging now and then." },
  { name: "Harbor Studio", kind: "customer", email: "billing@harbor.test", phone: "", address: "", tin: "", terms: 30, notes: "Pays in dollars, into the Ecobank USD account." },
  { name: "Kumasi Traders", kind: "customer", email: "orders@kumasitraders.test", phone: "032 555 0142", address: "Adum, Kumasi", tin: "C0007654321", terms: 14, notes: "" },
  { name: "Tamale Stores", kind: "customer", email: "", phone: "037 555 0163", address: "Central Market, Tamale", tin: "GHA-712345678-3", terms: 30, notes: "" },
  { name: "Tema Supplies", kind: "supplier", email: "sales@temasupplies.test", phone: "030 555 0120", address: "Community 1, Tema", tin: "C0002233445", terms: 30, notes: "Our main stock supplier." },
  { name: "Volta Packaging", kind: "supplier", email: "orders@voltapack.test", phone: "", address: "", tin: "", terms: 14, notes: "" },
] as const;

// A row of the trial balance: an account's balance on each day as a debit or a credit, or a worked-out line with none.
export interface TrialRow {
  account_id: number | null;
  code: string | null;
  name: string;
  type: AccountType;
  sub_type: string;
  debit: number[];
  credit: number[];
}

// A line of the general ledger as the query reads it.
export type LedgerRow = {
  account_id: number;
  entry_id: number;
  date: string;
  reference: string;
  description: string;
  memo: string | null;
  debit: number;
  credit: number;
};

export type DocumentViewsLoaded = Document & {
  readonly lines: readonly DocumentLine[];
  readonly contact: Contact | null;
  readonly creator: User | null;
  readonly issuer: User | null;
  readonly changer: User | null;
  readonly voider: User | null;
  readonly sender: User | null;
};

// Which documents the list's Show picks (I11).
export type DocumentShow = "all" | "draft" | "awaiting" | "overdue" | "paid" | "void";

// A model's name as a person says it, for what the API can't find: "CreditNote" is a credit note, a "Membership" a member.
export function modelWords(model: string): string {
  return model == "Membership" ? "member" : model.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
}
