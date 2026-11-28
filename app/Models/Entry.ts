import { Model } from "@hex-js/hex";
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

  // The document that made it, if one did (I5, I7, I1): it's read-only, and changes through the document. Documents
  // come after the journal, so none does yet; `source_type` and `source_id` are where they will say so.
  get madeByDocument(): boolean {
    return this.source_type !== null;
  }
}
