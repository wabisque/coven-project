import { DB } from "@coven-js/coven";
import CreateOrganisationRequest from "#app/Http/Requests/Organisations/CreateOrganisationRequest";
import UserResource from "#app/Http/Resources/UserResource";
import Organisation from "#app/Models/Organisation";
import { signedIn } from "#app/Http/internal";

// Starting another organisation: the signed-in user owns it and works in it from now on. 201, the user as the API has them. Nothing is asked of the organisation they're in, so someone in
// none can start one.
export default class OrganisationController {
  static readonly requests = { store: CreateOrganisationRequest };

  async store(request: CreateOrganisationRequest) {
    const user = await signedIn(request);

    await DB.transaction(async () => {
      const organisation = await Organisation.create({ name: request.validated("name") });

      await organisation.related("members").attach(user, { role: "owner" });
      await user.update({ current_organisation_id: organisation.id });
    });

    return new UserResource(await user.withOrganisations()).status(201);
  }
}
