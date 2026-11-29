import type { Request } from "@hex-js/hex";
import { Response } from "@hex-js/hex";
import DocumentFiles from "#app/Exports/DocumentFiles";
import type CurrentOrganisation from "#app/Support/CurrentOrganisation";
import Documents from "#app/Support/Documents";
import { signedIn } from "#app/Http/internal";

// An invoice or credit note as a PDF to send or keep (I9): `GET …/invoices/{invoice}/pdf` and `GET …/credit-notes/{creditNote}/pdf`, a download named by its number. What it says is the printed form
// (DocumentFiles), made from the same views as the page's, so a PDF and what's on screen agree to the pesewa. Anyone in the organisation may read them, as they may read the documents;
// each is found through the organisation, so another's id is a 404. A draft is marked as one — it has no number and isn't in the books — and a void one as void. Only our own credit notes are
// ours to print: a supplier's is theirs.
export default class DocumentFileController {
  private readonly current: CurrentOrganisation;

  constructor(current: CurrentOrganisation) {
    this.current = current;
  }

  async invoice(request: Request) {
    const organisation = this.current.organisation;
    const { printed, bytes } = await DocumentFiles.invoice(organisation, await Documents.find(organisation, "invoice", Number(request.route("invoice"))), (await signedIn(request)).name);

    return Response.download(bytes, printed.fileName);
  }

  async creditNote(request: Request) {
    const { printed, bytes } = await DocumentFiles.creditNote(this.current.organisation, Number(request.route("creditNote")), (await signedIn(request)).name);

    return Response.download(bytes, printed.fileName);
  }
}
