import type { CreditNoteView, DocumentFigures, InvoiceView, Party, PrintedDocument, PrintedLine, PrintedTotal } from "#app/Exports/internal";
import { amountText, fullDate, quantityText } from "#app/Exports/internal";

// An invoice or credit note as it's printed (I9): its title and number; who it's from and to; the facts beside them; its lines; what they add up to, with what's been paid and credited and what's
// still due; its notes and its foot — the browser's src/shared/printed.ts, so the file the API makes and the page's Print say the same. Amounts carry the currency's code, GHS: ₵ is in a
// font Helvetica doesn't have.
export default class PrintedDocuments {
  // An invoice: what's been paid on it — each payment recorded, each credit note, and anything a payment in Transactions settled — and what's still due.
  static invoice(invoice: InvoiceView, from: Party, to: Party, currency: string, rates: ReadonlyMap<number, { name: string }>): PrintedDocument {
    const number = invoice.number ?? "";
    // A draft isn't in the books and owes nothing yet: what it comes to is what would be due. A void one is owed nothing and has nothing paid on it.
    const issued = invoice.status != "draft" && invoice.status != "void";
    const owed = invoice.status == "draft" ? invoice.total : invoice.owed;
    const listed = invoice.payments.reduce((sum, payment) => sum + payment.amount, 0) + invoice.credits.reduce((sum, credit) => sum + credit.total, 0);
    const otherwise = invoice.total - owed - listed;
    const due = `${currency} ${amountText(owed, currency)}`;
    const paidOtherwise: PrintedTotal[] = issued && otherwise > 0 ? [{ label: "Paid", value: `−${amountText(otherwise, currency)}`, kind: "row" }] : [];

    return {
      title: invoice.status == "void" ? "INVOICE (VOID)" : invoice.status == "draft" ? "INVOICE (DRAFT)" : "INVOICE",
      number: number || "Not yet numbered",
      from: PrintedDocuments.party(from),
      toHeading: "Bill to",
      to: PrintedDocuments.party(to),
      facts: [
        { label: "Issued", value: fullDate(invoice.date), strong: false },
        { label: "Due", value: fullDate(invoice.due_date), strong: false },
        { label: "Amount due", value: due, strong: true },
      ],
      lines: PrintedDocuments.lines(invoice.lines, rates, currency),
      totals: [
        ...PrintedDocuments.figures(invoice, currency, "Total"),
        ...(issued ? invoice.payments : []).map((payment): PrintedTotal => ({ label: `Paid ${fullDate(payment.date)}`, value: `−${amountText(payment.amount, currency)}`, kind: "row" })),
        ...(issued ? invoice.credits : []).map((credit): PrintedTotal => ({ label: `Credit note ${credit.number}`, value: `−${amountText(credit.total, currency)}`, kind: "row" })),
        ...paidOtherwise,
        { label: "Amount due", value: due, kind: "due" },
      ],
      notes: invoice.notes,
      foot: `${from.name} · ${number || "Draft"}`,
      fileName: number ? `${number}.pdf` : `invoice-draft-${invoice.id}.pdf`,
    };
  }

  // A credit note of ours: what it credits, why, and what it comes to.
  static creditNote(note: CreditNoteView, from: Party, to: Party, currency: string, rates: ReadonlyMap<number, { name: string }>): PrintedDocument {
    return {
      title: note.status == "void" ? "CREDIT NOTE (VOID)" : "CREDIT NOTE",
      number: note.number,
      from: PrintedDocuments.party(from),
      toHeading: "Credit to",
      to: PrintedDocuments.party(to),
      facts: [
        { label: "Date", value: fullDate(note.date), strong: false },
        { label: "Credits", value: note.invoice_number, strong: false },
        { label: "Credit", value: `${currency} ${amountText(note.total, currency)}`, strong: true },
      ],
      lines: PrintedDocuments.lines(note.lines, rates, currency),
      totals: PrintedDocuments.figures(note, currency, "Credit"),
      notes: `Reason: ${note.reason}`,
      foot: `${from.name} · ${note.number}`,
      fileName: `${note.number}.pdf`,
    };
  }

  // A party's lines: the name, the address (a line for each of its own), how to reach them, and their tax numbers — each only if there is one.
  private static party(party: Party): string[] {
    const address = party.address.split("\n").map(line => line.trim());
    const reach = [party.phone, party.email].filter(Boolean).join(" · ");
    const numbers = [party.tin ? `TIN ${party.tin}` : "", party.vat_number ? `VAT reg. ${party.vat_number}` : ""].filter(Boolean).join(" · ");

    return [party.name, ...address, reach, numbers].filter(Boolean);
  }

  // What a document's lines add up to, before the payments: before tax, the tax by rate, the total.
  private static figures(document: DocumentFigures, currency: string, totalLabel: string): PrintedTotal[] {
    const inclusive = document.prices_include_tax;

    return [
      { label: inclusive ? "Of which before tax" : "Before tax", value: amountText(document.net, currency), kind: "row" },
      ...document.taxes.map((tax): PrintedTotal => ({ label: inclusive ? `Of which ${tax.name}` : tax.name, value: amountText(tax.amount, currency), kind: "row" })),
      { label: totalLabel, value: `${currency} ${amountText(document.total, currency)}`, kind: "total" },
    ];
  }

  // A document's lines, as printed: the quantity as typed, the price and amount without the currency.
  private static lines(lines: DocumentFigures["lines"], rates: ReadonlyMap<number, { name: string }>, currency: string): PrintedLine[] {
    return lines.map(line => ({
      description: line.description,
      quantity: quantityText(line.quantity),
      price: amountText(line.price, currency),
      tax: line.tax_rate_id === null ? "" : rates.get(line.tax_rate_id)?.name ?? "",
      amount: amountText(Math.round(line.quantity * line.price), currency),
    }));
  }
}
