import { belongsTo, belongsToMany, Model } from "@hex-js/hex";
import Organisation from "#app/Models/Organisation";

// Someone who signs in to Ledger: the organizations they belong to, each with their role in it (S5), and the one
// they're working in (S12). Their password's hash is never in their JSON.
export default class User extends Model.table("users", {
  casts: { email_verified_at: "datetime" },
  hidden: ["password"],
}) {
  readonly relations = {
    organizations: belongsToMany(() => Organisation, { table: "organisation_user", pivot: ["role"], timestamps: true }),
    currentOrganization: belongsTo(() => Organisation, { foreignKey: "current_organisation_id" }),
  };

  // Whether they've confirmed their email (S3).
  get verified() {
    return this.email_verified_at !== null;
  }
}
