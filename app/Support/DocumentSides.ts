import type { DocumentKind, DocumentSide } from "#app/Support/internal";
import { SIDES } from "#app/Support/internal";

// The two kinds of document and what differs between them.
export default class DocumentSides {
  static of(kind: DocumentKind): DocumentSide {
    return SIDES[kind];
  }
}
