import type { Request } from "@hex-js/hex";
import { AuthenticationError } from "@hex-js/hex";
import OpeningBalancesRequest from "#app/Http/Requests/Entries/OpeningBalancesRequest";
import EntryResource from "#app/Http/Resources/EntryResource";
import type CurrentOrganisation from "#app/Support/CurrentOrganisation";
import OpeningBalances from "#app/Support/OpeningBalances";

// The opening balances (T9; the stub's openingBalances() and saveOpeningBalances()): anyone in the organisation reads
// them; those who record save them, as one entry dated the day the books start. Saved with nothing, they're removed
// (204).
export default class OpeningBalanceController {
  static readonly requests = { update: OpeningBalancesRequest };

  private readonly current: CurrentOrganisation;

  constructor(current: CurrentOrganisation) {
    this.current = current;
  }

  async show() {
    return OpeningBalances.show(this.current.organisation);
  }

  async update(request: OpeningBalancesRequest) {
    const user = await signedIn(request);
    const entry = await OpeningBalances.save(this.current.organisation, user, request.opening());

    return entry ? new EntryResource(await entry.load("lines", "recorder", "changer")) : null;
  }
}

async function signedIn(request: Request) {
  const user = await request.user();

  if(!user)
    throw new AuthenticationError();

  return user;
}
