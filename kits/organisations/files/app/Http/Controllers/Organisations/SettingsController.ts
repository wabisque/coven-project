import { Gate } from "@coven-js/coven";
import UpdateSettingsRequest from "#app/Http/Requests/Organisations/UpdateSettingsRequest";
import OrganisationSettingsResource from "#app/Http/Resources/OrganisationSettingsResource";
import type CurrentOrganisation from "#app/Support/CurrentOrganisation";

// An organisation's settings, for its owner and admins: read, and saved as a whole, answered with them as they now are.
export default class SettingsController {
  static readonly requests = { update: UpdateSettingsRequest };

  private readonly current: CurrentOrganisation;

  constructor(current: CurrentOrganisation) {
    this.current = current;
  }

  async show() {
    await Gate.authorise("manageOrganisation", this.current.organisation);

    return new OrganisationSettingsResource(this.current.organisation);
  }

  async update(request: UpdateSettingsRequest) {
    const organisation = this.current.organisation;

    await organisation.update({ name: request.validated("name") });

    return new OrganisationSettingsResource(organisation);
  }
}
