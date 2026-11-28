import StarterBooks from "#app/Support/StarterBooks";
import type { SampleDocument, SampleEntry, SampleLine, SampleYearOf } from "#database/samples/internal";

// How sample invoices ask to be paid.
const PAYMENT_NOTES = "Payment GCB current account 1234567890, or MTN MoMo 024 000 0000.";
const WHOLESALERS = ["Accra Wholesale", "Kumasi Traders", "Tamale Stores"];
const SUPPLIER = "Tema Supplies";
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// The sample books' year (the stub's sample.ts, T12): a small trading business's year, from an opening entry on 1 January 2026
// to `today`, made by a fixed recipe with a seeded random, so it's the same every time. Each month: rent, card, cash and
// mobile money sales, a sale on credit to a wholesaler — an invoice, with VAT at 20% — and its payment, two stock purchases on
// credit — Tema Supplies' bills, VAT 20% included in them — last month's purchases paid, the cost of what was sold, wages and
// the PAYE and SSNIT they withhold, utilities, fuel, airtime, mobile money fees, service income, a loan repayment, and cash and
// mobile money moved to the bank. VAT is paid each quarter; some months add office supplies, repairs, the sale of the delivery
// van, scrap sold, or a payment in dollars (on the Ecobank USD account, at that day's rate).
//
// Lines name accounts by code; amounts are in the account's own currency's minor units. A line on Accounts receivable or
// payable names its contact, and a charge its due date: the wholesalers' sales are due after their terms (Kumasi Traders'
// are 14 days, so October's is overdue on `today`), the stock from Tema Supplies after 30 days. A draft waits for Adom Traders,
// and one Tamale Stores cancelled is voided. Each sale on credit is paid the next month, the payment recorded on it.
export default class SampleYear {
  // The day the sample books run to: what Ledger's stub treats as today.
  static readonly today = "2026-11-02";

  static generate(): SampleYearOf {
    const today = SampleYear.today;
    const random = SampleYear.seeded(2026);
    // An amount in cedis, to the nearest 50 pesewas.
    const between = (low: number, high: number) => Math.round((low + random() * (high - low)) * 2) * 50;
    // A share of an amount, to the nearest 50 pesewas.
    const share = (amount: number, part: number) => Math.round(amount * part / 50) * 50;
    const entries: SampleEntry[] = [];
    const invoices: SampleDocument[] = [];
    // Tema Supplies' bills, after the invoices, numbered as theirs are.
    const bills: SampleDocument[] = [];
    const add = (date: string, description: string, lines: readonly SampleLine[], options: { rate?: number; by?: string; pays?: number | null } = {}) => {
      if(date <= today)
        entries.push({ date, description, lines, rate: options.rate ?? null, opening: false, recordedBy: options.by ?? "Ama Mensah", pays: options.pays ?? null });
    };
    // Money from one account to another: [debit, credit].
    const move = (date: string, description: string, debit: string, credit: string, amount: number, by?: string) =>
      add(date, description, [[debit, amount, 0], [credit, 0, amount]], by ? { by } : {});
    // Stock bought on credit from Tema Supplies: their bill, VAT 20% included in what they charge, due after their terms.
    const purchase = (date: string, amount: number) => {
      if(date <= today)
        bills.push({ kind: "bill", number: `TS-${4301 + bills.length}`, pricesIncludeTax: true, date, dueDate: SampleYear.dueAfter(date, SUPPLIER), contact: SUPPLIER, lines: [{ description: "Stock for resale", account: "1200", quantity: 1, price: amount, rate: "VAT 20%" }], notes: "", issued: true, voided: null, recordedBy: "Kofi Boateng" });
    };

    entries.push({
      date: "2026-01-01",
      description: "Opening balances",
      lines: [
        ["1000", 120000, 0], ["1010", 1850000, 0], ["1020", 300000, 0], ["1100", 900000, 0, "", { contact: "Kumasi Traders", due: "2026-01-10" }], ["1200", 3000000, 0],
        ["1500", 6000000, 0], ["1510", 450000, 0], ["1520", 3000000, 0],
        ["2000", 0, 420000, "", { contact: SUPPLIER, due: "2026-01-20" }], ["2500", 0, 2800000], ["3000", 0, 5000000], ["3100", 0, 7400000],
      ],
      rate: null,
      opening: true,
      recordedBy: "Ama Mensah",
      pays: null,
    });

    let lastPurchases = 420000;
    let lastWithheld = 0;
    let quarterVat = 0;
    // What's to be paid next month, and on which invoice (none for the opening balance).
    let owed: { by: string; amount: number; invoice: number | null } = { by: "Kumasi Traders", amount: 900000, invoice: null };

    for(let month = 1; month <= 11; month++) {
      const day = (number: number) => `2026-${String(month).padStart(2, "0")}-${String(number).padStart(2, "0")}`;
      const name = MONTH_NAMES[month - 1] ?? "";
      const wholesaler = WHOLESALERS[month % WHOLESALERS.length] ?? "Accra Wholesale";
      let sales = 0;

      // The VAT collected last quarter, paid in the quarter's first month.
      if(month % 3 == 1 && quarterVat) {
        move(day(13), "VAT for last quarter", "2100", "1010", quarterVat);
        quarterVat = 0;
      }

      const weekend = between(900, 1600);

      sales += weekend;
      move(day(1), "Weekend card sales", "1010", "4000", weekend);
      move(day(2), `Rent, ${name}`, "6000", "1010", 180000);
      move(day(3), "Airtime and data", "6040", "1020", 18600);

      for(const date of [5, 12, 19, 26]) {
        const amount = between(2800, 4200);

        sales += amount;
        move(day(date), `Card sales, week ${SampleYear.weekOf(month, date)}`, "1010", "4000", amount);
      }

      const firstStock = between(5500, 8000);
      const secondStock = between(5500, 8000);

      purchase(day(6), firstStock);
      purchase(day(19), secondStock);
      add(day(20), "Payment to Tema supplier", [["2000", lastPurchases, 0, "", { contact: SUPPLIER, due: null }], ["1010", 0, lastPurchases]], { by: "Kofi Boateng" });
      lastPurchases = firstStock + secondStock;

      if(month % 3 == 2)
        move(day(7), "Office supplies", "6060", "1000", between(250, 450), "Kofi Boateng");

      let cash = 0;

      for(const date of [8, 22]) {
        const amount = between(600, 1400);

        cash += amount;
        move(day(date), "Cash sales", "1000", "4000", amount);
      }

      sales += cash;
      move(day(16), "Cash banked", "1010", "1000", share(cash, 0.5));

      const momo = between(1200, 2600);

      sales += momo;
      move(day(9), "Mobile money sales", "1020", "4000", momo);
      move(day(23), "Mobile money to bank", "1010", "1020", share(momo, 0.7));
      move(day(25), "Mobile money fees", "6050", "1020", between(60, 140));

      // A sale on credit, invoiced with VAT at 20%, paid the next month.
      const net = between(4000, 7000);
      const vat = Math.round(net * 0.2);

      sales += net;
      quarterVat += vat;

      if(day(10) <= today)
        invoices.push({ kind: "invoice", number: null, pricesIncludeTax: false, date: day(10), dueDate: SampleYear.dueAfter(day(10), wholesaler), contact: wholesaler, lines: [{ description: `Wholesale order, ${name}`, account: "4000", quantity: 1, price: net, rate: "VAT 20%" }], notes: PAYMENT_NOTES, issued: true, voided: null, recordedBy: "Ama Mensah" });

      // Last month's invoice paid, recorded on it.
      add(day(15), `Payment from ${owed.by}`, [["1010", owed.amount, 0], ["1100", 0, owed.amount, "", { contact: owed.by, due: null }]], { pays: owed.invoice });
      owed = { by: wholesaler, amount: net + vat, invoice: invoices.length - 1 };
      move(day(11), "Fuel", "6030", "1000", between(450, 900), "Kofi Boateng");

      if(lastWithheld)
        move(day(14), "PAYE and SSNIT for last month", "2110", "1010", lastWithheld);

      move(day(15), `Electricity and water, ${name}`, "6020", "1010", between(800, 1300));
      move(day(18), "Delivery and installation service", "1010", "4100", between(1500, 3500));
      move(day(21), "Loan repayment", "2500", "1010", 50000);
      add(day(27), `Staff wages, ${name}`, [["6010", 456000, 0], ["2110", 0, 60000, "PAYE and SSNIT withheld"], ["1010", 0, 396000]]);
      lastWithheld = 60000;

      if(month == 3) {
        move(day(17), "Sale of the delivery van", "1010", "1520", 3000000);
        move(day(24), "Repairs to the shop", "6070", "1010", between(900, 1500));
      }

      if(month == 6)
        move(day(12), "Scrap sold", "1000", "4900", 200000);

      if(month == 8) {
        add(day(13), "Payment from Harbor Studio", [["1030", 30000, 0, "Invoice HS-0847"], ["4100", 0, 348000]], { rate: 11.6 });
        move(day(29), "Late filing penalty", "6900", "1010", 100000);
      }

      if(month == 9)
        move(day(24), "Repairs to the shop", "6070", "1010", between(900, 1500));

      if(month == 10)
        add(day(27), "Payment from Harbor Studio", [["1030", 50000, 0, "Invoice HS-0921"], ["4100", 0, 600000]], { rate: 12 });

      move(day(28), `Cost of goods sold, ${name}`, "5000", "1200", share(sales, 0.55));
    }

    // An order Tamale Stores cancelled two days after it was invoiced: the invoice voided.
    invoices.push({ kind: "invoice", number: null, pricesIncludeTax: false, date: "2026-10-20", dueDate: SampleYear.dueAfter("2026-10-20", "Tamale Stores"), contact: "Tamale Stores", lines: [{ description: "Wholesale order, late October", account: "4000", quantity: 1, price: 390000, rate: "VAT 20%" }], notes: PAYMENT_NOTES, issued: true, voided: "2026-10-22", recordedBy: "Ama Mensah" });
    // Packaging seconds for Adom Traders, waiting to be issued.
    invoices.push({ kind: "invoice", number: null, pricesIncludeTax: false, date: today, dueDate: SampleYear.dueAfter(today, "Adom Traders"), contact: "Adom Traders", lines: [{ description: "Packaging seconds", account: "4000", quantity: 40, price: 2500, rate: "VAT 20%" }], notes: PAYMENT_NOTES, issued: false, voided: null, recordedBy: "Ama Mensah" });

    return { entries: entries.sort((a, b) => a.date.localeCompare(b.date)), invoices: [...invoices, ...bills] };
  }

  // A seeded random (mulberry32): the same sequence every time.
  private static seeded(seed: number): () => number {
    let state = seed;

    return () => {
      state = (state + 0x6D2B79F5) | 0;

      let mixed = Math.imul(state ^ (state >>> 15), 1 | state);

      mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;

      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
  }

  // When a charge on `date` to a contact is due: their terms in days later.
  private static dueAfter(date: string, contact: string): string {
    const terms = StarterBooks.contacts.find((one) => one.name == contact)?.terms ?? 30;

    return new Date(Date.parse(`${date}T00:00:00Z`) + terms * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  }

  // The week of the year a day falls in (weeks starting on 1 January).
  private static weekOf(month: number, day: number): number {
    const start = Date.UTC(2026, 0, 1);

    return Math.floor((Date.UTC(2026, month - 1, day) - start) / (7 * 24 * 60 * 60 * 1000)) + 1;
  }
}
