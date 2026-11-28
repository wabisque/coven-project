import type { Request } from "@hex-js/hex";
import { AuthenticationError, Gate, ValidationError } from "@hex-js/hex";
import BillRequest from "#app/Http/Requests/Documents/BillRequest";
import DocumentResource from "#app/Http/Resources/DocumentResource";
import type CurrentOrganisation from "#app/Support/CurrentOrganisation";
import DocumentViews from "#app/Support/DocumentViews";
import Documents from "#app/Support/Documents";
import Today from "#app/Support/Today";

// How many bills a page of the list holds (I11).
const PER_PAGE = 25;

// An organisation's bills (I1–I11; the stub's bills(), bill(), createBill(), updateBill(), enterBill(), voidBill() and
// deleteBill()). Anyone in the organisation reads them; those who record —
// the owner, admins and accountants — change them. Each is found through the organisation, so another's id is a 404. A draft
// isn't in the books; entering it makes its entry (I5), under the supplier's own number (I8).
export default class BillController {
  static readonly requests = { store: BillRequest, update: BillRequest };

  private readonly current: CurrentOrganisation;

  constructor(current: CurrentOrganisation) {
    this.current = current;
  }

  // A page of bills, newest first, filtered by what to show, a day range and a search of the number and the customer's
  // name, with how many match each tab, what's owed on every issued invoice and how much of it is overdue.
  async index(request: Request) {
    const show = (request.string("show") || "all") as (typeof DocumentViews.shows)[number];

    if(!DocumentViews.shows.includes(show))
      throw new ValidationError({ show: ["Choose what to show from the list."] });

    return DocumentViews.page(this.current.organisation, "bill", { show, from: request.string("from"), to: request.string("to"), search: request.string("search"), page: request.integer("page", 1) }, Today.date(), PER_PAGE);
  }

  async show(request: Request) {
    return this.view(await this.target(request));
  }

  async store(request: BillRequest) {
    const organisation = this.current.organisation;
    const document = await Documents.create(organisation, await signedIn(request), "bill", request.document());

    return (await this.view(document)).status(201);
  }

  async update(request: BillRequest) {
    const organisation = this.current.organisation;
    const document = await Documents.update(organisation, await signedIn(request), "bill", await this.target(request), request.document());

    return this.view(document);
  }

  async destroy(request: Request) {
    await Gate.authorise("record", this.current.organisation);
    await Documents.destroy("bill", await this.target(request));

    return null;
  }

  async enter(request: Request) {
    await Gate.authorise("record", this.current.organisation);

    return this.view(await Documents.issue(this.current.organisation, await signedIn(request), "bill", await this.target(request)));
  }

  async void(request: Request) {
    await Gate.authorise("record", this.current.organisation);

    return this.view(await Documents.void(this.current.organisation, await signedIn(request), "bill", await this.target(request)));
  }

  private target(request: Request) {
    return Documents.find(this.current.organisation, "bill", Number(request.route("bill")));
  }

  private async view(document: { id: number; contact_id: number }) {
    return new DocumentResource(await DocumentViews.one(this.current.organisation, "bill", document, Today.date()));
  }
}

async function signedIn(request: Request) {
  const user = await request.user();

  if(!user)
    throw new AuthenticationError();

  return user;
}
