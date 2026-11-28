import type Membership from "#app/Models/Membership";
import type Organisation from "#app/Models/Organisation";

// The organisation a request is for, and the signed-in user's membership in it (H26): one for each request (a
// scoped binding), set by the `organisation` middleware from the route's `{organisation}`, and read by what the
// route runs. Nothing's here before that middleware, which is an error to ask of. What a route finds in it, it
// finds through the organisation's relations — `current.organisation.related("memberships").where("user_id", id)
// .firstOrFail()`, 404 when it's another's — as Laravel's `$team->accounts()`: each query names its organisation.
export default class CurrentOrganisation {
  private held: { organisation: Organisation; membership: Membership } | null = null;

  set(organisation: Organisation, membership: Membership): this {
    this.held = { organisation, membership };

    return this;
  }

  // The organisation in the route.
  get organisation(): Organisation {
    return this.read().organisation;
  }

  // The signed-in user's place in it, and so their role.
  get membership(): Membership {
    return this.read().membership;
  }

  get role() {
    return this.membership.role;
  }

  private read() {
    if(!this.held)
      throw new Error("No organisation is set for this request: its route needs the `organisation` middleware.");

    return this.held;
  }
}
