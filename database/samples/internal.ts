// A line of a sample entry: [account code, debit, credit, memo, party] — in the account's own currency's minor units, and for
// a line on Receivables or Payables the contact by name and, on a charge, the day it's due (null on a payment).
export type SampleLine = readonly [code: string, debit: number, credit: number, memo?: string, party?: SampleParty];

export interface SampleParty {
  contact: string;
  due: string | null;
}

// An entry of the sample year, recorded by someone by name. `rate` is cedis per dollar, for an entry with a line on the dollar
// account. `pays` is, for a payment recorded on one of the sample's invoices (I7), which — by place in `invoices`.
export interface SampleEntry {
  date: string;
  description: string;
  lines: readonly SampleLine[];
  rate: number | null;
  opening: boolean;
  recordedBy: string;
  pays: number | null;
}

// One line of a sample invoice or bill (I2): its account by code, and its tax rate by name.
export interface SampleDocumentLine {
  description: string;
  account: string;
  quantity: number;
  price: number;
  rate: string;
}

// A sample invoice, issued or a draft (no number yet), or a supplier's bill with their number, its prices including VAT; a
// voided invoice is the day it was voided.
export interface SampleDocument {
  kind: "invoice" | "bill";
  number: string | null;
  pricesIncludeTax: boolean;
  date: string;
  dueDate: string;
  contact: string;
  lines: readonly SampleDocumentLine[];
  notes: string;
  issued: boolean;
  voided: string | null;
  recordedBy: string;
}

// The sample year: its entries, and its invoices and bills.
export interface SampleYearOf {
  entries: SampleEntry[];
  invoices: SampleDocument[];
}

// How sample invoices ask to be paid.
export const PAYMENT_NOTES = "Payment GCB current account 1234567890, or MTN MoMo 024 000 0000.";

export const WHOLESALERS = ["Accra Wholesale", "Kumasi Traders", "Tamale Stores"];

export const SUPPLIER = "Tema Supplies";

export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
