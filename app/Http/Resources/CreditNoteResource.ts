import { JsonResource } from "@hex-js/hex";
import type { CreditNoteViewed } from "#app/Http/Resources/internal";

// A credit note (I1) as CreditNotes has worked it out: the lines it credits, what it adds up to, whether it's void, and who
// issued and voided it, and when.
export default class CreditNoteResource extends JsonResource<CreditNoteViewed> {
  override toArray() {
    return this.resource;
  }
}
