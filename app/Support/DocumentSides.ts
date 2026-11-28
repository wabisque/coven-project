import type Account from "#app/Models/Account";
import type { DocumentKind } from "#app/Support/internal";

// What sets a bill apart from an invoice (I1; the stub's DOCUMENT_SIDES): who it's with, which accounts its lines go on,
// which side of the books its total goes on, and the words its refusals use for it.
interface DocumentSide {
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

const SIDES: Record<DocumentKind, DocumentSide> = {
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

// The two kinds of document and what differs between them.
export default class DocumentSides {
  static of(kind: DocumentKind): DocumentSide {
    return SIDES[kind];
  }
}
