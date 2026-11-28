import { JsonResource } from "@hex-js/hex";
import type TaxRate from "#app/Models/TaxRate";

// A tax rate (I3): its percentage in hundredths of a percent, the Tax account its tax goes to (none for a rate of
// nothing like Exempt), whether it's the default, archived, and how many lines use it (`used_on`: once one does,
// its percentage is fixed).
export default class TaxRateResource extends JsonResource<TaxRate> {
  override async toArray() {
    const rate = this.resource;

    return {
      id: rate.id,
      name: rate.name,
      rate: rate.rate,
      account_id: rate.account_id,
      is_default: rate.is_default,
      archived: rate.archived,
      used_on: await rate.usedOn(),
    };
  }
}
