import { Model } from "@hex-js/hex";
import CreditNote from "#app/Models/CreditNote";
import Document from "#app/Models/Document";
import EntryLine from "#app/Models/EntryLine";
import Organisation from "#app/Models/Organisation";
import User from "#app/Models/User";

// A journal entry (T1–T5): two or more lines that balance in the base currency, dated, with a reference of its own.
// `rate` is the base currency per unit of the one other currency its lines may be in (T4). Who recorded it and last
// changed it, and when, is kept (T5): `created_at` is when it was recorded.
export default class Entry extends Model.table("entries", {
  casts: { rate: "float", is_opening: "boolean", changed_at: "datetime" },
}) {
  readonly relations = {
    organisation: this.belongsTo(() => Organisation),
    lines: this.hasMany(() => EntryLine),
    recorder: this.belongsTo(() => User, { foreignKey: "recorded_by" }),
    changer: this.belongsTo(() => User, { foreignKey: "changed_by" }),
  };

  // Whether a document made it (I5, I7, I1): it's read-only, and changes through the document. `source_type` and `source_id`
  // say which.
  get madeByDocument(): boolean {
    return this.source_type !== null;
  }

  // The document that made it, as the entry says: an invoice's or a bill's own entry (I5), a payment recorded on one (I7), each
  // with the document's id and number; or a credit note's (I1), with its own id and number and the document's it credits.
  async source(): Promise<{ kind: string; id: number; number: string; on?: string; invoice_id?: number; invoice_number?: string } | null> {
    if(this.source_type == "credit") {
      const note = await CreditNote.where("id", this.source_id ?? 0).with("document").first();
      const document = (note as (typeof note & { readonly document: Document | null }) | null)?.document;

      return note ? { kind: "credit", id: note.id, number: note.number, invoice_id: note.document_id, invoice_number: document?.number ?? "", on: note.kind } : null;
    }

    if(this.source_type != "invoice" && this.source_type != "bill" && this.source_type != "payment")
      return null;

    const document = await Document.where("id", this.source_id ?? 0).first();

    if(!document)
      return null;

    return this.source_type == "payment"
      ? { kind: "payment", id: document.id, number: document.number ?? "", on: document.kind }
      : { kind: this.source_type, id: document.id, number: document.number ?? "" };
  }
}
