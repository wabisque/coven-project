import { Factory, Hash } from "@coven-js/coven";
import User from "#app/Models/User";

// Hashed once, not for every user a test makes.
const password = await Hash.make("password");

// A user, for tests and seeders: `await UserFactory.new().create({ name: "Ama" })`. They sign in with "password".
export default class UserFactory extends Factory.for(User) {
  definition() {
    return {
      name: `User ${this.index}`,
      email: `user${this.index}@example.test`,
      email_verified_at: new Date(),
      password,
    };
  }

  // A user who hasn't confirmed their email.
  unverified() {
    return this.state({ email_verified_at: null });
  }
}
