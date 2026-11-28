import type { Request } from "@hex-js/hex";
import { Gate, HttpError, ValidationError } from "@hex-js/hex";
import AccountRequest from "#app/Http/Requests/Accounts/AccountRequest";
import AccountResource from "#app/Http/Resources/AccountResource";
import ChartResource from "#app/Http/Resources/ChartResource";
import Account from "#app/Models/Account";
import AccountTypes from "#app/Support/AccountTypes";
import type CurrentOrganisation from "#app/Support/CurrentOrganisation";
import type { AccountType, CashFlowClass } from "#app/Support/internal";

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

    return new ChartResource(await organisation.load({ accounts: (query) => query.orderBy("id") }));
  }

  async store(request: AccountRequest) {
    const checked = await this.checked(request, null);
    // Read again, for the columns the database defaulted (system, archived).
    const account = await (await Account.create({ ...checked, organisation_id: this.current.organisation.id })).refresh();

    return new AccountResource(account).status(201);
  }

  async update(request: AccountRequest) {
    const account = await this.target(request);

    await account.update(await this.checked(request, account));

    return new AccountResource(account);
  }

  // Hides an account from the list and the pickers; its entries stay in the history and reports (G5).
  async archive(request: Request) {
    await Gate.authorise("record", this.current.organisation);

    const account = await this.target(request);

    if(account.system)
      throw new HttpError(422, "Ledger uses this account itself, so it can't be archived.");

    await account.update({ archived: true });

    return new AccountResource(account);
  }

  async restore(request: Request) {
    await Gate.authorise("record", this.current.organisation);

    const account = await this.target(request);

    await account.update({ archived: false });

    return new AccountResource(account);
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
