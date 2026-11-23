import { Factory, Hash } from "@hex-js/hex";
import User from "#app/Models/User";

// Every user it makes signs in with "password", hashed once.
const password = await Hash.make("password");

export default class UserFactory extends Factory.for(User) {
  definition() {
    return {
      name: `User ${this.index}`,
      email: `user${this.index}@ledger.test`,
      email_verified_at: new Date(),
      password,
      terms_accepted_at: new Date(),
    };
  }

  // A user who hasn't confirmed their email (S3).
  unverified() {
    return this.state({ email_verified_at: null });
  }
}
