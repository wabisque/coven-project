import type { Request } from "@hex-js/hex";
import { Gate, HttpError, ValidationError } from "@hex-js/hex";
import AccountRequest from "#app/Http/Requests/Accounts/AccountRequest";
import AccountResource from "#app/Http/Resources/AccountResource";
import ChartResource from "#app/Http/Resources/ChartResource";
import Account from "#app/Models/Account";
import EntryLine from "#app/Models/EntryLine";
import Balances from "#app/Support/Balances";
import AccountTypes from "#app/Support/AccountTypes";
import type CurrentOrganisation from "#app/Support/CurrentOrganisation";
import type { AccountType, CashFlowClass } from "#app/Support/internal";

// How many of an account's entries a page holds (T8).
const PER_PAGE = 25;

// An organisation's chart of accounts (G1–G10; the stub's accounts(), createAccount(), updateAccount(),
// archiveAccount(), restoreAccount(), deleteAccount() and markChartReviewed()). Anyone in the organisation reads it;
// those who record — the owner, admins and accountants — change it. Each account is found through the organisation's
// own relation, so another organisation's id is a 404.
export default class AccountController {
  static readonly requests = { store: AccountRequest, update: AccountRequest };

  private readonly current: CurrentOrganisation;

  constructor(current: CurrentOrganisation) {
    this.current = current;
  }

  async index() {
    const organisation = this.current.organisation;

    const chart = await organisation.load({ accounts: (query) => query.orderBy("id") });

    await Balances.load(organisation, chart.accounts);

    return new ChartResource(chart);
  }

  async store(request: AccountRequest) {
    const checked = await this.checked(request, null);
    // Read again, for the columns the database defaulted (system, archived).
    const account = await (await Account.create({ ...checked, organisation_id: this.current.organisation.id })).refresh();

    return (await this.shown(account)).status(201);
  }

  async update(request: AccountRequest) {
    const account = await this.target(request);

    await account.update(await this.checked(request, account));

    return this.shown(account);
  }

  // Hides an account from the list and the pickers; its entries stay in the history and reports (G5).
  async archive(request: Request) {
    await Gate.authorise("record", this.current.organisation);

    const account = await this.target(request);

    if(account.system)
      throw new HttpError(422, "Ledger uses this account itself, so it can't be archived.");

    await account.update({ archived: true });

    return this.shown(account);
  }

  async restore(request: Request) {
    await Gate.authorise("record", this.current.organisation);

    const account = await this.target(request);

    await account.update({ archived: false });

    return this.shown(account);
  }

  // Removes an account for good: only one with no entries, and not one Ledger uses itself (G5).
  async destroy(request: Request) {
    await Gate.authorise("record", this.current.organisation);

    const account = await this.target(request);

    if(account.system)
      throw new HttpError(422, "Ledger uses this account itself, so it can't be deleted.");

    if(await account.hasEntries())
      throw new HttpError(422, "This account has entries, so it can only be archived.");

    if(await this.current.organisation.related("taxRates").where("account_id", account.id).exists())
      throw new HttpError(422, "A tax rate uses this account, so it can't be deleted.");

    await account.delete();

    return null;
  }

  // The chart has been looked through (G10): the dashboard checklist's step is done.
  async review() {
    await Gate.authorise("record", this.current.organisation);
    await this.current.organisation.update({ chart_reviewed_at: new Date() });

    return null;
  }

  // One account's entries (T8), newest first within a day range: its debits and credits on each entry in its own
  // currency, and its balance after each (on its type's normal side, G8), how many match and how many there are on it.
  async entries(request: Request) {
    const account = await this.target(request);
    const sign = account.type == "asset" || account.type == "expense" ? 1 : -1;
    const lines = await EntryLine.query()
      .join("entries", "entries.id", "entry_lines.entry_id")
      .where("entry_lines.organisation_id", this.current.organisation.id)
      .where("entry_lines.account_id", account.id)
      .orderBy("entries.date")
      .orderBy("entries.id")
      .select("entries.id as id", "entries.date as date", "entries.reference as reference", "entries.description as description", "entry_lines.debit as debit", "entry_lines.credit as credit")
      .get();
    const entries: { id: number; date: string; reference: string; description: string; debit: number; credit: number; balance: number }[] = [];
    let balance = 0;

    // Oldest first, to keep the balance running; one row to an entry, however many of its lines are on the account.
    for(const line of lines) {
      const last = entries.at(-1);

      if(last?.id == line.id) {
        last.debit += line.debit;
        last.credit += line.credit;
      } else
        entries.push({ id: line.id, date: line.date, reference: line.reference, description: line.description, debit: line.debit, credit: line.credit, balance: 0 });
    }

    for(const entry of entries) {
      balance += sign * (entry.debit - entry.credit);
      entry.balance = balance;
    }

    const from = request.string("from");
    const to = request.string("to");
    const matching = entries.filter((entry) => (!from || entry.date >= from) && (!to || entry.date <= to)).reverse();
    const pages = Math.max(1, Math.ceil(matching.length / PER_PAGE));
    const page = Math.min(Math.max(1, request.integer("page", 1)), pages);

    return {
      currency: account.currency,
      rows: matching.slice((page - 1) * PER_PAGE, page * PER_PAGE),
      total: matching.length,
      recorded: entries.length,
      page,
      page_size: PER_PAGE,
    };
  }

  // The account, with what it stands at, as Accounts shows it.
  private async shown(account: Account) {
    await Balances.load(this.current.organisation, [account]);

    return new AccountResource(account);
  }

  private target(request: Request) {
    return this.current.organisation.related("accounts").where("id", Number(request.route("account"))).firstOrFail();
  }

  // What the form sent, as the chart keeps it, refused as the stub refused it (G2, G4, G7): on the field it's about.
  private async checked(request: AccountRequest, existing: Account | null) {
    const organisation = this.current.organisation;
    const input = request.validated();
    const type = input.type as AccountType;
    const name = input.name;
    const code = input.code ?? null;
    const others = () => organisation.related("accounts").where("id", "!=", existing?.id ?? 0);

    const sameName = await others().where("name", name).first();

    if(sameName)
      throw new ValidationError({ name: [`There's already an account named ${sameName.name}.`] });

    const sameCode = code === null ? null : await others().where("code", code).first();

    if(sameCode)
      throw new ValidationError({ code: [`${code} is already the code of ${sameCode.name}.`] });

    if(!AccountTypes.subTypes(type).includes(input.sub_type))
      throw new ValidationError({ sub_type: ["Choose one of the type's sub-types."] });

    if(input.currency != organisation.currency && !AccountTypes.foreignCurrency(type))
      throw new ValidationError({ currency: ["Only asset and liability accounts can have their own currency."] });

    if(existing && await existing.hasEntries() && (existing.type != type || existing.sub_type != input.sub_type || existing.currency != input.currency))
      throw new HttpError(422, "This account has entries, so its type, sub-type and currency can't change.");

    const cashFlow = (input.cash_flow ?? null) as CashFlowClass | null;

    if(cashFlow !== null && !AccountTypes.choosesCashFlow(type, input.sub_type))
      throw new ValidationError({ cash_flow: ["Only a balance-sheet account that isn't cash or bank has a cash-flow class."] });

    return {
      type,
      sub_type: input.sub_type,
      name,
      code,
      currency: input.currency,
      description: input.description ?? "",
      // A class that's the sub-type's own is no override.
      cash_flow: cashFlow === null || cashFlow == AccountTypes.cashFlowBySubType(type, input.sub_type) ? null : cashFlow,
    };
  }
}
