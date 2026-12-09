import { createHash } from "node:crypto";
import { Model } from "@coven-js/coven";

// Someone who signs in: their name, email (confirmed when `email_verified_at` is set) and password's hash, which is never in their JSON. Add the relations your app needs
// (`readonly relations = { posts: this.hasMany(() => Post) }`).
export default class User extends Model.table("users", {
  casts: { email_verified_at: "datetime" },
  hidden: ["password"],
}) {
  // Whether they've confirmed their email.
  get verified() {
    return this.email_verified_at != null;
  }

  // The same, as Laravel's MustVerifyEmail says it, for the `verified` middleware.
  hasVerifiedEmail() {
    return this.verified;
  }

  // What a confirmation link says their email is: its SHA-1, as Laravel's; the link's signature is what proves the app sent it.
  emailHash() {
    return createHash("sha1").update(this.email).digest("hex");
  }
}
