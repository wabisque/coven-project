import type { Request } from "@hex-js/hex";
import { HttpError, Response } from "@hex-js/hex";
import DocumentPdf from "#app/Exports/DocumentPdf";
import PrintedDocuments from "#app/Exports/PrintedDocuments";
import type { InvoiceView, Party } from "#app/Exports/internal";
import type Organisation from "#app/Models/Organisation";
import type CurrentOrganisation from "#app/Support/CurrentOrganisation";
import CreditNotes from "#app/Support/CreditNotes";
import DocumentViews from "#app/Support/DocumentViews";
import Documents from "#app/Support/Documents";
import Today from "#app/Support/Today";
import { signedIn } from "#app/Http/internal";

// An invoice or credit note as a PDF to send or keep (I9): `GET …/invoices/{invoice}/pdf` and `GET …/credit-notes/{creditNote}/pdf`, a download named by its number. What it says is the printed form
// (PrintedDocuments), made from the same views as the page's, so a PDF and what's on screen agree to the pesewa. Anyone in the organisation may read them, as they may read the documents;
// each is found through the organisation, so another's id is a 404. A draft is marked as one — it has no number and isn't in the books — and a void one as void. Only our own credit notes are
// ours to print: a supplier's is theirs.
export default class DocumentFileController {
  private readonly current: CurrentOrganisation;

  constructor(current: CurrentOrganisation) {
    this.current = current;
  }

  async invoice(request: Request) {
    const organisation = this.current.organisation;
    const found = await Documents.find(organisation, "invoice", Number(request.route("invoice")));
    // Its payments are what the view says of a draft or a void one (none) or of an issued one (each recorded).
    const view = await DocumentViews.one(organisation, "invoice", found, Today.date()) as unknown as InvoiceView;
    const rates = Documents.rateMap((await organisation.related("taxRates").get()).all());
    const printed = PrintedDocuments.invoice(view, await DocumentFileController.from(organisation), await this.to(organisation, found.contact_id), organisation.currency, rates);

    return Response.download(DocumentPdf.render(printed, (await signedIn(request)).name), printed.fileName);
  }

  async creditNote(request: Request) {
    const organisation = this.current.organisation;
    const found = await CreditNotes.find(organisation, Number(request.route("creditNote")));

    if(found.kind != "invoice")
      throw new HttpError(404, "That credit note isn't there.");

    const [view] = await CreditNotes.present(organisation, [found]);
    const rates = Documents.rateMap((await organisation.related("taxRates").get()).all());
    const printed = PrintedDocuments.creditNote(view!, await DocumentFileController.from(organisation), await this.to(organisation, found.contact_id), organisation.currency, rates);

    return Response.download(DocumentPdf.render(printed, (await signedIn(request)).name), printed.fileName);
  }

  // Who it's from: the organisation, with the details that head its documents (I9).
  private static async from(organisation: Organisation): Promise<Party> {
    return { name: organisation.name, address: organisation.address ?? "", phone: organisation.phone ?? "", email: organisation.email ?? "", tin: organisation.tin ?? "", vat_number: organisation.vat_number ?? "" };
  }

  // Who it's to: the contact.
  private async to(organisation: Organisation, contactId: number): Promise<Party> {
    const contact = await organisation.related("contacts").where("id", contactId).firstOrFail();

    return { name: contact.name, address: contact.address, phone: contact.phone, email: contact.email, tin: contact.tin, vat_number: "" };
  }
}
