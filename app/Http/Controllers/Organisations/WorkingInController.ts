import type { Request } from "@hex-js/hex";
import { AuthenticationError, HttpError } from "@hex-js/hex";
import SwitchOrganisationRequest from "#app/Http/Requests/Organisations/SwitchOrganisationRequest";
import UserResource from "#app/Http/Resources/UserResource";
import Membership from "#app/Models/Membership";

// The organisation the user works in (S12; the stub's switchOrganization()): another of theirs, by its id. The user
// as the API has them. 404 for one they aren't in, as H26's, one that isn't there alike.
export default class WorkingInController {
  static readonly requests = { update: SwitchOrganisationRequest };

  async update(request: SwitchOrganisationRequest) {
    const user = await signedIn(request);
    const id = Number(request.validated("organisation"));

    if(!await Membership.of(user, id))
      throw new HttpError(404, "You're not a member of that organisation.");

    await user.update({ current_organisation_id: id });

    return new UserResource(await user.withOrganisations());
  }
}

async function signedIn(request: Request) {
  const user = await request.user();

  if(!user)
    throw new AuthenticationError();

  return user;
}
