import { JsonResource } from "@hex-js/hex";
import AccountResource from "#app/Http/Resources/AccountResource";
import type Account from "#app/Models/Account";
import type Organisation from "#app/Models/Organisation";

// An organisation's chart of accounts (G), as Ledger asks for it: its base currency, whether the chart it started
// from has been reviewed (G10), and its accounts in code order — archived ones too, which the page hides.
export default class ChartResource extends JsonResource<Organisation & { readonly accounts: readonly Account[] }> {
  override toArray() {
    const organisation = this.resource;

    return {
      currency: organisation.currency,
      reviewed: organisation.chart_reviewed_at != null,
      accounts: AccountResource.collection(organisation.accounts),
    };
  }
}
