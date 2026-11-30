import type { Next, Request, Response } from "@coven-js/coven";
import { HttpError } from "@coven-js/coven";
import Membership from "#app/Models/Membership";
import type CurrentOrganisation from "#app/Support/CurrentOrganisation";

// The `organisation` middleware, as Jetstream's team routes: a route in `/organisations/{organisation}`
// only for a member of it, who is the request's `CurrentOrganisation`, with their role. Anyone else — signed in
// or not, the organisation there or not — gets 404, so the app doesn't tell anyone an organisation exists. After
// `auth`.
export default class EnsureOrganisationMember {
  private readonly current: CurrentOrganisation;

  constructor(current: CurrentOrganisation) {
    this.current = current;
  }

  async handle(request: Request, next: Next): Promise<Response> {
    const user = await request.user();
    const id = Number(request.route("organisation"));
    const membership = user && Number.isSafeInteger(id)
      ? await Membership.where("organisation_id", id).where("user_id", user.id).with("organisation").first()
      : null;

    // The foreign key keeps its organisation there; a membership without one is as good as none.
    if(!membership?.organisation)
      throw new HttpError(404, "Not Found");

    this.current.set(membership.organisation, membership);

    return next(request);
  }
}
