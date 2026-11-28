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
