import type { Request } from "@hex-js/hex";
import { AuthenticationError, DB } from "@hex-js/hex";
import CreateOrganisationRequest from "#app/Http/Requests/Organisations/CreateOrganisationRequest";
import UserResource from "#app/Http/Resources/UserResource";
import Organisation from "#app/Models/Organisation";
import ChartTemplate from "#app/Support/ChartTemplate";

// Starting another organisation (S12; the stub's createOrganization()): the signed-in user owns it and works in it
// from now on. 201, the user as the API has them. Nothing is asked of the organisation they're in, so someone in
// none can start one.
export default class OrganisationController {
  static readonly requests = { store: CreateOrganisationRequest };

  async store(request: CreateOrganisationRequest) {
    const user = await signedIn(request);
    const { name, currency } = request.validated();

    await DB.transaction(async () => {
      const organisation = await Organisation.create({ name, currency });

      await organisation.related("members").attach(user, { role: "owner" });
      await ChartTemplate.start(organisation);
      await user.update({ current_organisation_id: organisation.id });
    });

    return new UserResource(await user.withOrganisations()).status(201);
  }
}

async function signedIn(request: Request) {
  const user = await request.user();

  if(!user)
    throw new AuthenticationError();

  return user;
}
