import type { Request } from "@hex-js/hex";
import { DB, Gate, HttpError, ValidationError } from "@hex-js/hex";
import TaxRateRequest from "#app/Http/Requests/TaxRates/TaxRateRequest";
import TaxRateResource from "#app/Http/Resources/TaxRateResource";
import TaxRate from "#app/Models/TaxRate";
import type CurrentOrganisation from "#app/Support/CurrentOrganisation";

// An organisation's tax rates (I3; the stub's taxRates(), createTaxRate() and its kin). Anyone in the organisation
// reads them, since every invoice and bill line picks one; the owner and admins change them. Each is found through the
// organisation's own relation, so another organisation's id is a 404.
export default class TaxRateController {
  static readonly requests = { store: TaxRateRequest, update: TaxRateRequest };

  private readonly current: CurrentOrganisation;

  constructor(current: CurrentOrganisation) {
    this.current = current;
  }

  // Every rate, the archived ones too, in the order they were added.
  async index() {
    return TaxRateResource.collection(await this.current.organisation.related("taxRates").orderBy("id").get());
  }

  async store(request: TaxRateRequest) {
    const checked = await this.checked(request, null);
    const rate = await this.save(checked, null);

    return new TaxRateResource(rate).status(201);
  }

  async update(request: TaxRateRequest) {
    const rate = await this.target(request);

    return new TaxRateResource(await this.save(await this.checked(request, rate), rate));
  }

  // Hides a rate from new lines; lines already using it keep it (I3). The default stays.
  async archive(request: Request) {
    await Gate.authorise("manageOrganisation", this.current.organisation);

    const rate = await this.target(request);

    if(rate.is_default)
      throw new HttpError(422, "It's the default: make another rate the default first.");

    await rate.update({ archived: true });

    return new TaxRateResource(rate);
  }

  async restore(request: Request) {
    await Gate.authorise("manageOrganisation", this.current.organisation);

    const rate = await this.target(request);

    await rate.update({ archived: false });

    return new TaxRateResource(rate);
  }

  // Removes a rate for good: only one no line uses, and not the default.
  async destroy(request: Request) {
    await Gate.authorise("manageOrganisation", this.current.organisation);

    const rate = await this.target(request);

    if(await rate.usedOn())
      throw new HttpError(422, "Lines on invoices or bills use it, so it can only be archived.");

    if(rate.is_default)
      throw new HttpError(422, "It's the default: make another rate the default first.");

    await rate.delete();

    return null;
  }

  private target(request: Request) {
    return this.current.organisation.related("taxRates").where("id", Number(request.route("taxRate"))).firstOrFail();
  }

  // Saves the checked input, as the only default if it's to be: in one transaction, so there's one at all times.
  private save(input: Awaited<ReturnType<TaxRateController["checked"]>>, existing: TaxRate | null): Promise<TaxRate> {
    const organisation = this.current.organisation;

    return DB.transaction(async () => {
      let rate = existing;

      if(rate)
        await rate.update(input);
      else
        rate = await TaxRate.create({ ...input, organisation_id: organisation.id });

      if(input.is_default)
        await organisation.related("taxRates").where("id", "!=", rate.id).update({ is_default: 0 });

      return rate.refresh();
    });
  }

  // The input as it's kept, refused as the stub refused it (I3): a name of its own; a percentage fixed once lines use
  // it; one of its own Tax accounts, needed above 0%; always a default, which isn't archived.
  private async checked(request: TaxRateRequest, existing: TaxRate | null) {
    const organisation = this.current.organisation;
    const input = request.validated();
    const clash = await organisation.related("taxRates").where("id", "!=", existing?.id ?? 0).where("name", input.name).first();

    if(clash)
      throw new ValidationError({ name: [`There's already a rate called ${clash.name}.`] });

    if(existing && input.rate != existing.rate && await existing.usedOn())
      throw new ValidationError({ rate: ["Lines on invoices or bills use it, so its percentage stays: add a new rate instead."] });

    const accountId = input.account_id ?? null;

    if(accountId !== null) {
      const account = await organisation.related("accounts").where("id", accountId).first();

      if(!account || account.sub_type != "Tax" || account.archived)
        throw new ValidationError({ account_id: ["Choose one of your Tax accounts."] });
    }

    if(input.rate > 0 && accountId === null)
      throw new ValidationError({ account_id: ["Choose the Tax account its tax goes to."] });

    const isDefault = Boolean(input.is_default);

    if(existing?.is_default && !isDefault)
      throw new ValidationError({ is_default: ["There's always a default: make another rate the default instead."] });

    if(existing?.archived && isDefault)
      throw new ValidationError({ is_default: ["Restore it before making it the default."] });

    return { name: input.name, rate: input.rate, account_id: accountId, is_default: isDefault };
  }
}
