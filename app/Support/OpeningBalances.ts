import { HttpError, ValidationError } from "@hex-js/hex";
import type Account from "#app/Models/Account";
import Entry from "#app/Models/Entry";
import type Organisation from "#app/Models/Organisation";
import type User from "#app/Models/User";
import Balances from "#app/Support/Balances";
import BookNumbers from "#app/Support/BookNumbers";
import Journal from "#app/Support/Journal";
import type { OpeningInput } from "#app/Support/internal";
import Today from "#app/Support/Today";

// The opening balances (T9): the balance-sheet accounts' balances on the day the books start, kept as one entry — an
// asset's as a debit, a liability's or equity's as a credit, a negative balance the other way — with the difference on
// Opening balance equity. Entries can't be dated before it.
export default class OpeningBalances {
  // The account the opening entry balances against: Opening balance equity (G10).
  static async equity(organisation: Organisation): Promise<Account | null> {
    return await organisation.related("accounts").where("code", "3900").first()
      ?? await organisation.related("accounts").where("type", "equity").where("system", 1).first();
  }

  // The opening entry, with its lines, if there is one.
  static async entry(organisation: Organisation) {
    return organisation.related("entries").where("is_opening", 1).with("lines").first();
  }

  // The opening balances as the page shows them: the day the books start (this year's first, until they're saved), each
  // balance-sheet account's balance then, and the rate for each other currency (the opening entry's, or the last used).
  static async show(organisation: Organisation) {
    const opening = await OpeningBalances.entry(organisation);
    const equity = await OpeningBalances.equity(organisation);
    const accounts = await organisation.related("accounts").orderBy("id").get();
    const earliest = await organisation.related("entries").where("is_opening", 0).orderBy("date").first();
    const onOpening = (account: Account) => (opening?.lines ?? []).filter((line) => line.account_id == account.id);
    const rates: Record<string, number> = {};

    for(const currency of new Set(accounts.map((account) => account.currency))) {
      const rate = currency == organisation.currency ? null : opening?.rate ?? await Balances.latestRate(organisation, currency);

      if(rate)
        rates[currency] = rate;
    }

    return {
      currency: organisation.currency,
      books_start: opening?.date ?? `${Today.date().slice(0, 4)}-01-01`,
      entry_id: opening?.id ?? null,
      earliest_entry: earliest?.date ?? null,
      lock_date: organisation.lock_date,
      rates,
      accounts: accounts
        .filter((account) => account.type == "asset" || account.type == "liability" || account.type == "equity")
        .filter((account) => account.id != equity?.id)
        .filter((account) => !account.archived || onOpening(account).length > 0)
        .map((account) => {
          const sign = account.type == "asset" ? 1 : -1;
          const lines = onOpening(account);

          return {
            id: account.id,
            code: account.code,
            name: account.name,
            type: account.type,
            currency: account.currency,
            amount: sign * lines.reduce((sum, line) => sum + line.debit - line.credit, 0),
            party: Journal.isParty(account),
            parties: lines.flatMap((line) => line.contact_id === null ? [] : [{ contact_id: line.contact_id, amount: sign * (line.debit - line.credit), due_date: line.due_date ?? opening?.date ?? "" }]),
          };
        }).all(),
    };
  }

  // Keeps them as the opening entry, replacing the one there was; balances of nothing remove it (then null). The refusals
  // are the stub's, in its words: on `date`, `amounts` and `rate`, and — for a locked book, or a chart without Opening
  // balance equity — on nothing.
  static async save(organisation: Organisation, user: User, input: OpeningInput): Promise<Entry | null> {
    const existing = await OpeningBalances.entry(organisation);
    const equity = await OpeningBalances.equity(organisation);
    const earliest = await organisation.related("entries").where("is_opening", 0).orderBy("date").first();

    if(!Journal.isDay(input.date))
      throw invalid("date", "Enter the day your books start.");

    if(earliest && input.date > earliest.date)
      throw invalid("date", `Your first entry is dated ${earliest.date}, so the books can't start after that.`);

    if(existing && Journal.isLocked(organisation, existing.date))
      throw new HttpError(422, `The books are locked up to ${organisation.lock_date}, so the opening balances can't be changed.`);

    if(Journal.isLocked(organisation, input.date))
      throw invalid("date", `The books are locked up to ${organisation.lock_date}: choose a later day.`);

    if(!equity)
      throw new HttpError(422, "There's no Opening balance equity account to balance against.");

    const accounts = await organisation.related("accounts").get();
    const contacts = await organisation.related("contacts").get();
    const lines: { account: Account; debit: number; credit: number; contact_id: number | null; due_date: string | null }[] = [];
    let other: string | null = null;

    for(const { account_id, amount, parties } of input.amounts) {
      const account = accounts.find((one) => one.id == account_id);

      if(!amount)
        continue;

      if(!account || account.id == equity.id || !(account.type == "asset" || account.type == "liability" || account.type == "equity"))
        throw invalid("amounts", "Opening balances are for balance-sheet accounts.");

      if(!Number.isInteger(amount) || Math.abs(amount) > 1e12)
        throw invalid("amounts", "Enter each balance like 1,250.50.");

      if(account.currency != organisation.currency) {
        if(other && other != account.currency)
          throw invalid("amounts", "Opening balances can be in one other currency at most.");

        other = account.currency;
      }

      const sign = account.type == "asset" ? 1 : -1;

      if(Journal.isParty(account)) {
        for(const party of OpeningBalances.checkParties(account, amount, parties, contacts))
          lines.push({ account, debit: Math.max(sign * party.amount, 0), credit: Math.max(-sign * party.amount, 0), contact_id: party.contact_id, due_date: party.due_date });

        continue;
      }

      lines.push({ account, debit: Math.max(sign * amount, 0), credit: Math.max(-sign * amount, 0), contact_id: null, due_date: null });
    }

    const rate = other ? input.rates[other] ?? null : null;

    if(other && !(rate && rate > 0))
      throw invalid("rate", `Enter the rate for ${other}.`);

    if(!lines.length) {
      await existing?.delete();

      return null;
    }

    const base = (line: { account: Account; debit: number; credit: number }) => Journal.baseAmount(organisation.currency, line.account, rate, line.debit - line.credit);
    const difference = lines.reduce((sum, line) => sum + base(line), 0);
    const kept = lines.map((line) => ({
      account_id: line.account.id,
      memo: "",
      debit: line.debit,
      credit: line.credit,
      base_debit: Math.max(base(line), 0),
      base_credit: Math.max(-base(line), 0),
      contact_id: line.contact_id,
      due_date: line.due_date,
    }));

    if(difference)
      kept.push({ account_id: equity.id, memo: "The difference", debit: Math.max(-difference, 0), credit: Math.max(difference, 0), base_debit: Math.max(-difference, 0), base_credit: Math.max(difference, 0), contact_id: null, due_date: null });

    const reference = existing?.reference ?? await BookNumbers.suggestedReference(organisation);

    return Journal.save(organisation, user, { date: input.date, reference, description: "Opening balances", rate, lines: kept }, existing, { is_opening: true });
  }

  // A Receivables or Payables account's opening balance, by contact (K6): each a contact of the right kind, an amount above
  // zero and a due date, and together the account's balance.
  private static checkParties(account: Account, amount: number, parties: OpeningInput["amounts"][number]["parties"], contacts: readonly { id: number; kind: string }[]) {
    const receivable = account.sub_type == "Receivables";

    if(!parties.length)
      throw invalid("amounts", `Split ${account.name}'s balance by who ${receivable ? "owes it" : "it's owed to"}.`);

    for(const party of parties) {
      const contact = contacts.find((one) => one.id == party.contact_id);

      if(!contact || contact.kind == (receivable ? "supplier" : "customer"))
        throw invalid("amounts", `Choose ${receivable ? "a customer" : "a supplier"} for each of ${account.name}'s amounts.`);

      if(!Number.isInteger(party.amount) || party.amount <= 0 || party.amount > 1e12)
        throw invalid("amounts", `Enter each of ${account.name}'s amounts like 1,250.50.`);

      if(!Journal.isDay(party.due_date))
        throw invalid("amounts", `Enter when each of ${account.name}'s amounts is due.`);
    }

    if(parties.reduce((sum, party) => sum + party.amount, 0) != amount)
      throw invalid("amounts", `${account.name}'s amounts don't add up to its balance.`);

    return parties;
  }
}

function invalid(field: string, message: string) {
  return new ValidationError({ [field]: [message] });
}
