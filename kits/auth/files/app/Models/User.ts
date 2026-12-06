import { createHash } from "node:crypto";
import { Model } from "@coven-js/coven";

// Someone who signs in: their name, email (confirmed when `email_verified_at` is set, a new one waiting as `pending_email`) and password's hash, which is never in their JSON. Add the
// relations your app needs (`readonly relations = { posts: this.hasMany(() => Post) }`).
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

  // What a confirmation link says an email is: its SHA-1, as Laravel's; the link's signature is what proves the app sent it. Their email's unless one is given — the new one waiting,
  // whose link says the same.
  emailHash(email: string = this.email) {
    return createHash("sha1").update(email).digest("hex");
  }
}
