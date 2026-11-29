import type { Request } from "@hex-js/hex";
import { Gate, HttpError, Mail, ValidationError } from "@hex-js/hex";
import EmailDocumentRequest from "#app/Http/Requests/Documents/EmailDocumentRequest";
import InvoiceRequest from "#app/Http/Requests/Documents/InvoiceRequest";
import DocumentResource from "#app/Http/Resources/DocumentResource";
import DocumentFiles from "#app/Exports/DocumentFiles";
import InvoiceMail from "#app/Mail/InvoiceMail";
import type CurrentOrganisation from "#app/Support/CurrentOrganisation";
import DocumentViews from "#app/Support/DocumentViews";
import Documents from "#app/Support/Documents";
import Today from "#app/Support/Today";
import { PER_PAGE, signedIn } from "#app/Http/internal";

// An organisation's invoices (I1–I11; the stub's invoices(), invoice(), createInvoice(), updateInvoice(), issueInvoice(),
// voidInvoice(), deleteInvoice(), markSent() and markNotSent()). Anyone in the organisation reads them; those who record —
// the owner, admins and accountants — change them. Each is found through the organisation, so another's id is a 404. A draft
// isn't in the books and has no number; issuing it makes its entry and numbers it (I5, I8).
export default class InvoiceController {
  static readonly requests = { store: InvoiceRequest, update: InvoiceRequest, email: EmailDocumentRequest };

  private readonly current: CurrentOrganisation;

  constructor(current: CurrentOrganisation) {
    this.current = current;
  }

  // A page of invoices, newest first, filtered by what to show, a day range and a search of the number and the customer's
  // name, with how many match each tab, what's owed on every issued invoice and how much of it is overdue.
  async index(request: Request) {
    const show = (request.string("show") || "all") as (typeof DocumentViews.shows)[number];

    if(!DocumentViews.shows.includes(show))
      throw new ValidationError({ show: ["Choose what to show from the list."] });

    return DocumentViews.page(this.current.organisation, "invoice", { show, from: request.string("from"), to: request.string("to"), search: request.string("search"), page: request.integer("page", 1) }, Today.date(), PER_PAGE);
  }

  async show(request: Request) {
    return this.view(await this.target(request));
  }

  async store(request: InvoiceRequest) {
    const organisation = this.current.organisation;
    const document = await Documents.create(organisation, await signedIn(request), "invoice", request.document());

    return (await this.view(document)).status(201);
  }

  async update(request: InvoiceRequest) {
    const organisation = this.current.organisation;
    const document = await Documents.update(organisation, await signedIn(request), "invoice", await this.target(request), request.document());

    return this.view(document);
  }

  async destroy(request: Request) {
    await Gate.authorise("record", this.current.organisation);
    await Documents.destroy("invoice", await this.target(request));

    return null;
  }

  async issue(request: Request) {
    await Gate.authorise("record", this.current.organisation);

    return this.view(await Documents.issue(this.current.organisation, await signedIn(request), "invoice", await this.target(request)));
  }

  async void(request: Request) {
    await Gate.authorise("record", this.current.organisation);

    return this.view(await Documents.void(this.current.organisation, await signedIn(request), "invoice", await this.target(request)));
  }

  async markSent(request: Request) {
    await Gate.authorise("record", this.current.organisation);

    return this.view(await Documents.markSent(await signedIn(request), await this.target(request)));
  }

  // Sends an issued invoice to its customer by email, the invoice attached as a PDF (H44): queued, so the request doesn't wait on the mail
  // server. A draft or a void one isn't sent, and a customer with no email address has none to send it to — each said in words, as a 422.
  // Sending it marks it as sent, by whoever sent it, unless it already was; a copy goes to the sender if they ask.
  async email(request: EmailDocumentRequest) {
    const organisation = this.current.organisation;
    const found = await this.target(request);
    const sender = await signedIn(request);

    if(found.isDraft)
      throw new HttpError(422, "Issue the invoice before emailing it.");

    if(found.voided_at !== null)
      throw new HttpError(422, `${found.number} is void.`);

    const contact = await organisation.related("contacts").where("id", found.contact_id).firstOrFail();
    const address = contact.email.trim();

    if(!address)
      throw new ValidationError({ email: [`${contact.name} has no email address: add one to the contact first.`] });

    const { printed, bytes } = await DocumentFiles.invoice(organisation, found, sender.name);
    const fact = (label: string) => printed.facts.find((each) => each.label == label)?.value ?? "";
    const mail = new InvoiceMail({
      organisation: organisation.name,
      customer: contact.name,
      number: printed.number,
      due: fact("Due"),
      amount: fact("Amount due"),
      message: request.validated("message")?.toString().trim() ?? "",
      replyTo: organisation.email || sender.email,
      file: bytes,
      fileName: printed.fileName,
    });

    await (request.validated("copy") === true ? Mail.to(address).cc(sender.email) : Mail.to(address)).queue(mail);

    if(found.sent_at === null)
      await Documents.markSent(sender, found);

    return this.view(found);
  }

  async markNotSent(request: Request) {
    await Gate.authorise("record", this.current.organisation);

    return this.view(await Documents.markNotSent(await this.target(request)));
  }

  private target(request: Request) {
    return Documents.find(this.current.organisation, "invoice", Number(request.route("invoice")));
  }

  private async view(document: { id: number; contact_id: number }) {
    return new DocumentResource(await DocumentViews.one(this.current.organisation, "invoice", document, Today.date()));
  }
}

