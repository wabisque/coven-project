import Account from "#app/Models/Account";
import DocumentLine from "#app/Models/DocumentLine";
import Entry from "#app/Models/Entry";
import EntryLine from "#app/Models/EntryLine";
import type Organisation from "#app/Models/Organisation";

// What an account stands at, worked out from the entries (T12, G7, G8): in its own currency and in the base one,
// positive on its type's normal side — debits minus credits for assets and expenses, credits minus debits for the rest.
// An account in another currency is worth its balance at the latest rate (G7); one with no rate yet, what it was
// recorded at.
export default class Balances {
  // The rate last used for a currency (D5), on or before a day: what a balance in it is worth in the base currency
  // then — the rate of the newest entry that has a line on an account in that currency. Null if there's none.
  static async latestRate(organisation: Organisation, currency: string, to = "9999-12-31"): Promise<number | null> {
    const entry = await Entry.query()
      .join("entry_lines", "entry_lines.entry_id", "entries.id")
      .join("accounts", "accounts.id", "entry_lines.account_id")
      .where("entries.organisation_id", organisation.id)
      .where("accounts.currency", currency)
      .whereNotNull("entries.rate")
      .where("entries.date", "<=", to)
      .orderBy("entries.date", "desc")
      .orderBy("entries.id", "desc")
      .select("entries.rate")
      .first();

    return entry?.rate == null ? null : Number(entry.rate);
  }

  // What each account's lines add up to, up to a day: debits and credits in its own currency, and what they were recorded
  // at in the base one (debit minus credit), by the account's id.
  private static async sums(organisation: Organisation, to: string) {
    const sums = await EntryLine.query()
      .join("entries", "entries.id", "entry_lines.entry_id")
      .where("entry_lines.organisation_id", organisation.id)
      .where("entries.date", "<=", to)
      .groupBy("entry_lines.account_id")
      .selectRaw<{ account_id: number; debit: string; credit: string; recorded: string; lines: number }>(
        "entry_lines.account_id as account_id, sum(entry_lines.debit) as debit, sum(entry_lines.credit) as credit, "
        + "sum(cast(entry_lines.base_debit as signed) - cast(entry_lines.base_credit as signed)) as recorded, count(*) as `lines`",
      )
      .get();

    return new Map(sums.map((row) => [row.account_id, row]));
  }

  // Each account's balances, up to a day: a map by the account's id. Accounts nothing is recorded on are in it too.
  static async of(organisation: Organisation, accounts: readonly Account[], to = "9999-12-31"): Promise<Map<number, { balance: number; base_balance: number; has_entries: boolean }>> {
    const found = await Balances.sums(organisation, to);
    // An account a document's lines name — a draft's too — is as good as one with entries: its type can't change, nor can it go.
    const named = new Set((await DocumentLine.query().join("documents", "documents.id", "document_lines.document_id").where("documents.organisation_id", organisation.id).groupBy("document_lines.account_id").selectRaw<{ account_id: number }>("document_lines.account_id as account_id").get()).map((row) => row.account_id));
    const rates = new Map<string, number | null>();
    const standing = new Map<number, { balance: number; base_balance: number; has_entries: boolean }>();

    for(const account of accounts) {
      const row = found.get(account.id);
      const own = Number(row?.debit ?? 0) - Number(row?.credit ?? 0);
      const sign = account.type == "asset" || account.type == "expense" ? 1 : -1;
      let base = Number(row?.recorded ?? 0);

      if(account.currency != organisation.currency) {
        if(!rates.has(account.currency))
          rates.set(account.currency, await Balances.latestRate(organisation, account.currency, to));

        const rate = rates.get(account.currency);

        if(rate)
          base = Math.round(own * rate);
      }

      standing.set(account.id, { balance: sign * own, base_balance: sign * base, has_entries: row !== undefined || named.has(account.id) });
    }

    return standing;
  }

  // What the accounts in other currencies are worth on a day, at the latest rate then, less what they were recorded at
  // (P10): positive, an unrealised gain. An account with no rate yet is worth what it was recorded at.
  static async revaluation(organisation: Organisation, accounts: readonly Account[], to: string): Promise<number> {
    const found = await Balances.sums(organisation, to);
    const rates = new Map<string, number | null>();
    let gain = 0;

    for(const account of accounts.filter((one) => one.currency != organisation.currency)) {
      const row = found.get(account.id);
      const own = Number(row?.debit ?? 0) - Number(row?.credit ?? 0);

      if(!rates.has(account.currency))
        rates.set(account.currency, await Balances.latestRate(organisation, account.currency, to));

      const rate = rates.get(account.currency);

      if(rate)
        gain += Math.round(own * rate) - Number(row?.recorded ?? 0);
    }

    return gain;
  }

  // Debits minus credits in the base currency over each account's lines between two days (each included, `from` open
  // with null): a map by the account's id, without the accounts nothing is recorded on. With `own`, in each account's own
  // currency.
  static async net(organisation: Organisation, from: string | null, to: string, own = false): Promise<Map<number, number>> {
    const query = EntryLine.query()
      .join("entries", "entries.id", "entry_lines.entry_id")
      .where("entry_lines.organisation_id", organisation.id)
      .where("entries.date", "<=", to);

    if(from)
      query.where("entries.date", ">=", from);

    const sums = await query
      .groupBy("entry_lines.account_id")
      .selectRaw<{ account_id: number; net: string }>(own
        ? "entry_lines.account_id as account_id, sum(cast(entry_lines.debit as signed) - cast(entry_lines.credit as signed)) as net"
        : "entry_lines.account_id as account_id, sum(cast(entry_lines.base_debit as signed) - cast(entry_lines.base_credit as signed)) as net")
      .get();

    return new Map(sums.map((row) => [row.account_id, Number(row.net)]));
  }

  // Gives each account its standing, so a list of them doesn't ask for it one by one.
  static async load(organisation: Organisation, accounts: readonly Account[]): Promise<void> {
    const standing = await Balances.of(organisation, accounts);

    for(const account of accounts)
      account.standing = standing.get(account.id) ?? null;
  }
}
