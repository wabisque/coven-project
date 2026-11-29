import Account from "#app/Models/Account";
import type Organisation from "#app/Models/Organisation";
import { ROWS } from "#app/Support/internal";

export default class ChartTemplate {
  // Gives a new organisation its chart (G10), in its base currency. With `sample`, the sample books' extras too,
  // and the chart counts as reviewed: the organisation starts established, as the stub's does.
  static async start(organisation: Organisation, options: { sample?: boolean } = {}): Promise<void> {
    const sample = options.sample ?? false;

    await Account.query().insert(ROWS
      .filter(([, , , , extra]) => sample || (extra?.currency === undefined && !extra?.archived))
      .map(([code, name, type, subType, extra]) => ({
        organisation_id: organisation.id,
        code,
        name,
        type,
        sub_type: subType,
        currency: extra?.currency ?? organisation.currency,
        description: extra?.description ?? "",
        // The table's booleans are 0 and 1 when written in a batch.
        system: extra?.system ? 1 : 0,
        archived: extra?.archived ? 1 : 0,
      })));

    if(sample)
      await organisation.update({ chart_reviewed_at: new Date() });
  }
}
