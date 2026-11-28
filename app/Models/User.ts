import { createHash } from "node:crypto";
import { Model } from "@hex-js/hex";
import Organisation from "#app/Models/Organisation";

// Someone who signs in to Ledger: the organisations they belong to, each with their role in it (S5), and the one
// they're working in (S12); when they agreed to the terms (A7). Their password's hash is never in their JSON.
export default class User extends Model.table("users", {
  casts: { email_verified_at: "datetime", terms_accepted_at: "datetime" },
  hidden: ["password"],
}) {
  readonly relations = {
    organisations: this.belongsToMany(() => Organisation, {
      table: "organisation_user",
      pivot: ["role"],
      timestamps: true,
    }),
    currentOrganisation: this.belongsTo(() => Organisation, { foreignKey: "current_organisation_id" }),
  };

  // Them, with their organisations loaded, by name: as their resource answers with them (H24).
  withOrganisations() {
    // Loaded through a User, not `this`, whose relations TypeScript can't read inside the class: `this` there is
    // whichever class extends it.
    const user: User = this;

    return user.load({ organisations: (query) => query.orderBy("name") });
  }

  // Whether they've confirmed their email (S3).
  get verified() {
    return this.email_verified_at != null;
  }

  // The same, as Laravel's MustVerifyEmail says it, for the `verified` middleware.
  hasVerifiedEmail() {
    return this.verified;
  }

  // What a confirmation link says an email is (H22): its SHA-1, as Laravel's; the link's signature is what proves
  // the app sent it. Their email's unless one is given — the new one waiting (S3), whose link says the same.
  emailHash(email: string = this.email) {
    return createHash("sha1").update(email).digest("hex");
  }
}
