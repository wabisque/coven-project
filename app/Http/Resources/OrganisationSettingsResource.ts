import { JsonResource } from "@hex-js/hex";
import type Organisation from "#app/Models/Organisation";

// An organisation's settings (S14, I9), as Settings › Organisation shows them: its name, base currency, the month
// its fiscal year starts in, what heads its invoices, and whether the currency is fixed by transactions (D5).
export default class OrganisationSettingsResource extends JsonResource<Organisation> {
  override async toArray() {
    const organisation = this.resource;

    return {
      name: organisation.name,
      currency: organisation.currency,
      fiscal_year_start: organisation.fiscal_year_start,
      address: organisation.address,
      phone: organisation.phone,
      email: organisation.email,
      tin: organisation.tin,
      vat_number: organisation.vat_number,
      has_transactions: await organisation.hasTransactions(),
    };
  }
}
