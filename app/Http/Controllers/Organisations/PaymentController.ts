import type { Request } from "@hex-js/hex";
import { AuthenticationError, Gate } from "@hex-js/hex";
import PaymentRequest from "#app/Http/Requests/Documents/PaymentRequest";
import DocumentResource from "#app/Http/Resources/DocumentResource";
import type CurrentOrganisation from "#app/Support/CurrentOrganisation";
import DocumentViews from "#app/Support/DocumentViews";
import Documents from "#app/Support/Documents";
import Payments from "#app/Support/Payments";
import Today from "#app/Support/Today";
import type { DocumentKind } from "#app/Support/internal";

// Payments on invoices and bills (I7; the stub's recordPayment(), removePayment() and paymentAccount()): recorded on a
// document in the books, removed by their entry's id, each answered with the document as it now stands. Those who record
// change them. The document and the payment are each found through the organisation, so another's id is a 404.
export default class PaymentController {
  static readonly requests = { store: PaymentRequest };

  private readonly current: CurrentOrganisation;

  constructor(current: CurrentOrganisation) {
    this.current = current;
  }

  async store(request: PaymentRequest) {
    const organisation = this.current.organisation;
    const kind: DocumentKind = request.route("invoice") != null ? "invoice" : "bill";
    const document = await Documents.find(organisation, kind, Number(request.route(kind)));

    await Payments.record(organisation, await signedIn(request), kind, document, request.payment());

    return new DocumentResource(await DocumentViews.one(organisation, kind, document, Today.date()));
  }

  async destroy(request: Request) {
    const organisation = this.current.organisation;

    await Gate.authorise("record", organisation);

    const document = await Payments.remove(organisation, Number(request.route("entry")));

    return new DocumentResource(await DocumentViews.one(organisation, document.kind as DocumentKind, document, Today.date()));
  }

  // The cash or bank account the latest payment on invoices went into, for the next to start on.
  async invoiceAccount() {
    return { account_id: await Payments.latestAccount(this.current.organisation, "invoice") };
  }

  async billAccount() {
    return { account_id: await Payments.latestAccount(this.current.organisation, "bill") };
  }
}

async function signedIn(request: Request) {
  const user = await request.user();

  if(!user)
    throw new AuthenticationError();

  return user;
}
