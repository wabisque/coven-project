import { FormRequest, Gate } from "@hex-js/hex";
import Organisation from "#app/Models/Organisation";

// Emailing an invoice or a credit note to its customer (I9, H44, H46): a message of the sender's own to go in the mail, if there is one, and whether the sender
// wants a copy. Neither is needed. Those who record may ask — checked first, so a viewer isn't told what's wrong with it.
export default class EmailDocumentRequest extends FormRequest.rules({
  message: "nullable|string|max:1000",
  copy: "nullable|boolean",
}) {
  override async authorise() {
    await Gate.authorise("record", await Organisation.findOrFail(Number(this.route("organisation"))));

    return true;
  }
}
