import type { DocumentTotals } from "#app/Support/internal";

// What an invoice, bill or credit note adds up to (I3; the stub's lineFigures() and invoiceFigures()). A line's amount is its
// quantity times its price, rounded to the minor unit; with prices before tax, its tax is the rate on that; with prices that
// include it, the tax is worked out of the amount. Rates are in hundredths of a percent.
export default class DocumentFigures {
  static of(lines: readonly { quantity: number; price: number; tax_rate_id: number }[], rates: ReadonlyMap<number, { name: string; rate: number }>, includesTax: boolean): DocumentTotals {
    const taxes: DocumentTotals["taxes"] = [];
    const figures = lines.map((line) => {
      const rate = rates.get(line.tax_rate_id);
      const amount = Math.round(line.quantity * line.price);
      const net = includesTax ? Math.round(amount * 10000 / (10000 + (rate?.rate ?? 0))) : amount;
      const tax = includesTax ? amount - net : Math.round(amount * (rate?.rate ?? 0) / 10000);
      const found = taxes.find((one) => one.tax_rate_id == line.tax_rate_id);

      if(found)
        found.amount += tax;
      else if(tax)
        taxes.push({ tax_rate_id: line.tax_rate_id, name: rate?.name ?? "Tax", amount: tax });

      return { net, tax };
    });
    const net = figures.reduce((sum, one) => sum + one.net, 0);

    return { lines: figures, taxes, net, total: net + figures.reduce((sum, one) => sum + one.tax, 0) };
  }
}
