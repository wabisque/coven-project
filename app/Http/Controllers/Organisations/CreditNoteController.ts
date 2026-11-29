import type { Request } from "@hex-js/hex";
import { Gate, HttpError, Mail, ValidationError } from "@hex-js/hex";
import DocumentFiles from "#app/Exports/DocumentFiles";
import EmailDocumentRequest from "#app/Http/Requests/Documents/EmailDocumentRequest";
import InvoiceMail from "#app/Mail/InvoiceMail";
import CreditNoteRequest from "#app/Http/Requests/Documents/CreditNoteRequest";
import CreditNoteResource from "#app/Http/Resources/CreditNoteResource";
import type CurrentOrganisation from "#app/Support/CurrentOrganisation";
import CreditNotes from "#app/Support/CreditNotes";
import Documents from "#app/Support/Documents";
import type { DocumentKind } from "#app/Support/internal";
import { PER_PAGE, signedIn } from "#app/Http/internal";

// An organisation's credit notes (I1; the stub's creditNotes(), supplierCreditNotes(), creditNote(), createCreditNote(),
// createSupplierCreditNote() and voidCreditNote()). Anyone in the organisation reads them; those who record make and void
// them. Each is found through the organisation, so another's id is a 404.
export default class CreditNoteController {
  static readonly requests = { store: CreditNoteRequest, email: EmailDocumentRequest };

  private readonly current: CurrentOrganisation;

  constructor(current: CurrentOrganisation) {
    this.current = current;
  }

  // Our credit notes, made from invoices.
  async index(request: Request) {
    return this.page(request, "invoice");
  }

  // Suppliers' credit notes, made from bills.
  async suppliers(request: Request) {
    return this.page(request, "bill");
  }

  async show(request: Request) {
    return this.view(await CreditNotes.find(this.current.organisation, Number(request.route("creditNote"))));
  }

  // Credits an invoice or a bill in the books (the one the route names).
  async store(request: CreditNoteRequest) {
    const organisation = this.current.organisation;
    const kind: DocumentKind = request.route("invoice") != null ? "invoice" : "bill";
    const document = await Documents.find(organisation, kind, Number(request.route(kind)));
    const note = await CreditNotes.create(organisation, await signedIn(request), kind, document, request.credit());

    return (await this.view(await CreditNotes.find(organisation, note.id))).status(201);
  }

  // Sends a credit note of ours to the customer it credits, as a PDF attached (H46): queued, as an invoice's is (H44). A void one isn't sent, nor to a customer with no address; a supplier's isn't ours to send.
  async email(request: EmailDocumentRequest) {
    const organisation = this.current.organisation;
    const found = await CreditNotes.find(organisation, Number(request.route("creditNote")));
    const sender = await signedIn(request);

    if(found.kind != "invoice")
      throw new HttpError(404, "That credit note isn't there.");

    if(found.voided_at !== null)
      throw new HttpError(422, `${found.number} is void.`);

    const contact = await organisation.related("contacts").where("id", found.contact_id).firstOrFail();
    const address = contact.email.trim();

    if(!address)
      throw new ValidationError({ email: [`${contact.name} has no email address: add one to the contact first.`] });

    const { printed, bytes } = await DocumentFiles.creditNote(organisation, found.id, sender.name);
    const fact = (label: string) => printed.facts.find((each) => each.label == label)?.value ?? "";
    const mail = new InvoiceMail({
      kind: "credit note",
      organisation: organisation.name,
      customer: contact.name,
      number: printed.number,
      due: fact("Credits"),
      amount: fact("Credit"),
      message: request.validated("message")?.toString().trim() ?? "",
      replyTo: organisation.email || sender.email,
      file: bytes,
      fileName: printed.fileName,
    });

    await (request.validated("copy") === true ? Mail.to(address).cc(sender.email) : Mail.to(address)).queue(mail);

    return this.view(found);
  }

  async void(request: Request) {
    const organisation = this.current.organisation;

    await Gate.authorise("record", organisation);

    const found = await CreditNotes.find(organisation, Number(request.route("creditNote")));

    await CreditNotes.void(organisation, await signedIn(request), found);

    return this.view(await CreditNotes.find(organisation, found.id));
  }

  private async page(request: Request, kind: DocumentKind) {
    const show = (request.string("show") || "all") as (typeof CreditNotes.shows)[number];

    if(!CreditNotes.shows.includes(show))
      throw new ValidationError({ show: ["Choose what to show from the list."] });

    return CreditNotes.page(this.current.organisation, kind, { show, from: request.string("from"), to: request.string("to"), search: request.string("search"), page: request.integer("page", 1) }, PER_PAGE);
  }

  private async view(note: Awaited<ReturnType<typeof CreditNotes.find>>) {
    return new CreditNoteResource((await CreditNotes.present(this.current.organisation, [note]))[0] as NonNullable<Awaited<ReturnType<typeof CreditNotes.present>>[number]>);
  }
}

