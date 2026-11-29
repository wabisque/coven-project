import DocumentPdf from "#app/Exports/DocumentPdf";
import PrintedDocuments from "#app/Exports/PrintedDocuments";
import type { InvoiceView, Party, PrintedDocument } from "#app/Exports/internal";
import type Organisation from "#app/Models/Organisation";
import CreditNotes from "#app/Support/CreditNotes";
import DocumentViews from "#app/Support/DocumentViews";
import Documents from "#app/Support/Documents";
import Today from "#app/Support/Today";
import { HttpError } from "@hex-js/hex";

// An invoice or a credit note as the PDF made of it (I9): the printed form (PrintedDocuments) from the same views as the pages', drawn by
// DocumentPdf. What the download answers with (DocumentFileController) and what an emailed invoice carries (InvoiceMail) are one file, made here.
// `who` is whom the footer says printed it.
export default class DocumentFiles {
  static async invoice(organisation: Organisation, found: { id: number; contact_id: number }, who: string): Promise<{ printed: PrintedDocument; bytes: Uint8Array }> {
    // Its payments are what the view says of a draft or a void one (none) or of an issued one (each recorded).
    const view = await DocumentViews.one(organisation, "invoice", found as Parameters<typeof DocumentViews.one>[2], Today.date()) as unknown as InvoiceView;
    const rates = Documents.rateMap((await organisation.related("taxRates").get()).all());
    const printed = PrintedDocuments.invoice(view, DocumentFiles.from(organisation), await DocumentFiles.to(organisation, found.contact_id), organisation.currency, rates);

    return { printed, bytes: DocumentPdf.render(printed, who) };
  }

  // Only our own credit notes are ours to print: a supplier's is theirs.
  static async creditNote(organisation: Organisation, id: number, who: string): Promise<{ printed: PrintedDocument; bytes: Uint8Array }> {
    const found = await CreditNotes.find(organisation, id);

    if(found.kind != "invoice")
      throw new HttpError(404, "That credit note isn't there.");

    const [view] = await CreditNotes.present(organisation, [found]);
    const rates = Documents.rateMap((await organisation.related("taxRates").get()).all());
    const printed = PrintedDocuments.creditNote(view!, DocumentFiles.from(organisation), await DocumentFiles.to(organisation, found.contact_id), organisation.currency, rates);

    return { printed, bytes: DocumentPdf.render(printed, who) };
  }

  // Who it's from: the organisation, with the details that head its documents.
  private static from(organisation: Organisation): Party {
    return { name: organisation.name, address: organisation.address ?? "", phone: organisation.phone ?? "", email: organisation.email ?? "", tin: organisation.tin ?? "", vat_number: organisation.vat_number ?? "" };
  }

  // Who it's to: the contact.
  private static async to(organisation: Organisation, contactId: number): Promise<Party> {
    const contact = await organisation.related("contacts").where("id", contactId).firstOrFail();

    return { name: contact.name, address: contact.address, phone: contact.phone, email: contact.email, tin: contact.tin, vat_number: "" };
  }
}
