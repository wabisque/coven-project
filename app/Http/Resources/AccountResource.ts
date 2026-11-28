import { JsonResource } from "@hex-js/hex";
import type Account from "#app/Models/Account";

// An account in the chart (G1–G8), as Accounts lists it. `balance` is in the account's own currency and `base_balance`
// in the organisation's, in minor units and positive on its type's normal side (G8), as Balances worked them out (nothing
// if they weren't). `has_entries` says whether its type, sub-type and currency are fixed (G4).
export default class AccountResource extends JsonResource<Account> {
  override async toArray() {
    const account = this.resource;

    return {
      id: account.id,
      code: account.code,
      name: account.name,
      type: account.type,
      sub_type: account.sub_type,
      currency: account.currency,
      balance: account.standing?.balance ?? 0,
      base_balance: account.standing?.base_balance ?? 0,
      description: account.description,
      cash_flow: account.cash_flow,
      system: account.system,
      archived: account.archived,
      has_entries: await account.hasEntries(),
    };
  }
}
