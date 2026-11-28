import type { Request } from "@hex-js/hex";
import { AuthenticationError, Gate, ValidationError } from "@hex-js/hex";
import CreditNoteRequest from "#app/Http/Requests/Documents/CreditNoteRequest";
import CreditNoteResource from "#app/Http/Resources/CreditNoteResource";
import type CurrentOrganisation from "#app/Support/CurrentOrganisation";
import CreditNotes from "#app/Support/CreditNotes";
import Documents from "#app/Support/Documents";
import type { DocumentKind } from "#app/Support/internal";

// How many credit notes a page of the list holds.
const PER_PAGE = 25;

// An organisation's credit notes (I1; the stub's creditNotes(), supplierCreditNotes(), creditNote(), createCreditNote(),
// createSupplierCreditNote() and voidCreditNote()). Anyone in the organisation reads them; those who record make and void
// them. Each is found through the organisation, so another's id is a 404.
export default class CreditNoteController {
  static readonly requests = { store: CreditNoteRequest };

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

async function signedIn(request: Request) {
  const user = await request.user();

  if(!user)
    throw new AuthenticationError();

  return user;
}
