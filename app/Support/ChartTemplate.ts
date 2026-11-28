import Account from "#app/Models/Account";
import type Organisation from "#app/Models/Organisation";
import type { AccountType } from "#app/Support/internal";

type Row = readonly [code: string, name: string, type: AccountType, subType: string, extra?: { description?: string; system?: boolean; archived?: boolean; currency?: string }];

// The small-business chart a new organisation starts from (G10), numbered by type (G2): the stub's template, whose
// sample extras — a dollar account and an archived van — only the sample books have. Ledger uses the `system`
// accounts itself: receivables and payables for invoices and bills (I), retained earnings for the year's close (P9),
// opening balance equity for the opening balances (T9).
const ROWS: readonly Row[] = [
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

export default class ChartTemplate {
  // Gives a new organisation its chart (G10), in its base currency. With `sample`, the sample books' extras too,
  // and the chart counts as reviewed: the organisation starts established, as the stub's does.
  static async start(organisation: Organisation, options: { sample?: boolean } = {}): Promise<void> {
    const sample = options.sample ?? false;

    await Account.query().insert(ROWS
      .filter(([, , , , extra]) => sample || (extra?.currency === undefined && !extra?.archived))
      .map(([code, name, type, subType, extra]) => ({
        organisation_id: organisation.id,
        code,
        name,
        type,
        sub_type: subType,
        currency: extra?.currency ?? organisation.currency,
        description: extra?.description ?? "",
        // The table's booleans are 0 and 1 when written in a batch.
        system: extra?.system ? 1 : 0,
        archived: extra?.archived ? 1 : 0,
      })));

    if(sample)
      await organisation.update({ chart_reviewed_at: new Date() });
  }
}
