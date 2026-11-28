import { Gate, ValidationError } from "@hex-js/hex";
import UpdateSettingsRequest from "#app/Http/Requests/Organisations/UpdateSettingsRequest";
import OrganisationSettingsResource from "#app/Http/Resources/OrganisationSettingsResource";
import type CurrentOrganisation from "#app/Support/CurrentOrganisation";

// An organisation's settings (S14, I9; the stub's organizationSettings() and updateOrganization()), for its owner
// and admins: read, and saved as a whole, answered with them as they now are. Its base currency can't change once
// it has transactions (D5), 422 on `currency`.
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
    const input = request.validated();

    if(input.currency != organisation.currency && await organisation.hasTransactions())
      throw new ValidationError({ currency: ["The base currency can't change now that the organisation has transactions."] });

    await organisation.update({
      name: input.name,
      currency: input.currency,
      fiscal_year_start: input.fiscal_year_start,
      address: input.address ?? "",
      phone: input.phone ?? "",
      email: input.email ?? "",
      tin: input.tin ?? "",
      vat_number: input.vat_number ?? "",
    });

    return new OrganisationSettingsResource(organisation);
  }
}
