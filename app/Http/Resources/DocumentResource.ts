import { JsonResource } from "@hex-js/hex";
import type DocumentViews from "#app/Support/DocumentViews";

type Viewed = Awaited<ReturnType<typeof DocumentViews.one>>;

// An invoice or bill (I1–I10) as DocumentViews has worked it out: its lines, what it adds up to, what's owed on it and its
// status, who made, issued, changed, voided and sent it, and when.
export default class DocumentResource extends JsonResource<Viewed> {
  override toArray() {
    return this.resource;
  }
}
