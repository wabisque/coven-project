import { JsonResource } from "@coven-js/coven";
import type User from "#app/Models/User";

// The signed-in user, as the API answers with them: who they are, whether their email is confirmed and a new one waiting to be.
export default class UserResource extends JsonResource<User> {
  override toArray() {
    const user = this.resource;

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      verified: user.verified,
      pending_email: user.pending_email ?? null,
    };
  }
}
