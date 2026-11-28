import type Account from "#app/Models/Account";
import type Membership from "#app/Models/Membership";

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
