import { JsonResource } from "@hex-js/hex";
import type CreditNotes from "#app/Support/CreditNotes";

type Viewed = Awaited<ReturnType<typeof CreditNotes.present>>[number];

// A credit note (I1) as CreditNotes has worked it out: the lines it credits, what it adds up to, whether it's void, and who
// issued and voided it, and when.
export default class CreditNoteResource extends JsonResource<Viewed> {
  override toArray() {
    return this.resource;
  }
}
