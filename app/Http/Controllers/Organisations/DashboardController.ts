import type { Request } from "@hex-js/hex";
import { ValidationError } from "@hex-js/hex";
import type CurrentOrganisation from "#app/Support/CurrentOrganisation";
import Dashboard from "#app/Support/Dashboard";
import Today from "#app/Support/Today";

// An organisation's dashboard (D1–D8; the stub's dashboard()): read by everyone in it, a viewer too, for a `period` — the
// month (the default), quarter or fiscal year so far.
export default class DashboardController {
  private readonly current: CurrentOrganisation;

  constructor(current: CurrentOrganisation) {
    this.current = current;
  }

  async show(request: Request) {
    const period = request.string("period") || "month";

    if(period != "month" && period != "quarter" && period != "year")
      throw new ValidationError({ period: ["Choose a period from the list."] });

    return Dashboard.of(this.current.organisation, period, Today.date());
  }
}
