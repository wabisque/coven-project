import type { Request } from "@hex-js/hex";
import { AuthenticationError, Gate } from "@hex-js/hex";
import EntryRequest from "#app/Http/Requests/Entries/EntryRequest";
import EntryDetailResource from "#app/Http/Resources/EntryDetailResource";
import EntryResource from "#app/Http/Resources/EntryResource";
import Balances from "#app/Support/Balances";
import BookNumbers from "#app/Support/BookNumbers";
import type CurrentOrganisation from "#app/Support/CurrentOrganisation";
import Journal from "#app/Support/Journal";
import Today from "#app/Support/Today";

// How many entries a page of the list holds (T6).
const PER_PAGE = 25;

// An organisation's journal (T1–T7; the stub's entries(), entry(), entrySetup(), createEntry(), updateEntry() and
// deleteEntry()). Anyone in the organisation reads it; those who record — the owner, admins and accountants — change it.
// Each entry is found through the organisation's own relation, so another organisation's id is a 404. An entry a document
// made (I5) changes through the document, and one in the locked period (S7) doesn't change at all.
export default class EntryController {
  static readonly requests = { store: EntryRequest, update: EntryRequest };

  private readonly current: CurrentOrganisation;

  constructor(current: CurrentOrganisation) {
    this.current = current;
  }

  // A page of the entries, newest first, filtered by a day range, an account and a search of the description and the
  // reference (T6): each with the accounts it touches and its total — its debits in the base currency — and how many match
  // and how many there are in all.
  async index(request: Request) {
    const organisation = this.current.organisation;
    const from = request.string("from");
    const to = request.string("to");
    const account = request.integer("account");
    const search = request.string("search").trim();
    const like = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
    const matching = () => {
      const query = organisation.related("entries");

      if(from) query.where("date", ">=", from);
      if(to) query.where("date", "<=", to);
      if(account) query.whereHas("lines", (lines) => lines.where("account_id", account));
      if(search) query.where((group) => group.where("description", "like", like).orWhere("reference", "like", like));

      return query;
    };
    const total = await matching().count();
    const pages = Math.max(1, Math.ceil(total / PER_PAGE));
    const page = Math.min(Math.max(1, request.integer("page", 1)), pages);
    const entries = await matching().with("lines.account").orderBy("date", "desc").orderBy("id", "desc").forPage(page, PER_PAGE).get();

    return {
      currency: organisation.currency,
      rows: entries.map((entry) => {
        const lines = [...entry.lines].sort((a, b) => a.id - b.id);

        return {
          id: entry.id,
          date: entry.date,
          reference: entry.reference,
          description: entry.description,
          accounts: [...new Set(lines.map((line) => line.account?.name ?? ""))],
          amount: lines.reduce((sum, line) => sum + line.base_debit, 0),
        };
      }).all(),
      total,
      recorded: await organisation.related("entries").count(),
      page,
      page_size: PER_PAGE,
    };
  }

  async show(request: Request) {
    const entry = await this.target(request).with("organisation", "lines.account", "lines.contact", "recorder", "changer").firstOrFail();

    return new EntryDetailResource(entry);
  }

  // What the journal form starts from (T1, T4): today, the next reference (S8), the day the books start (T9), the lock
  // date (S7), and the rate last used for each other currency the chart has an account in (T10).
  async setup() {
    const organisation = this.current.organisation;
    const currencies = await organisation.related("accounts").pluck("currency");
    const rates: Record<string, number> = {};

    for(const currency of new Set(currencies)) {
      const rate = currency == organisation.currency ? null : await Balances.latestRate(organisation, currency);

      if(rate)
        rates[currency] = rate;
    }

    return {
      currency: organisation.currency,
      today: Today.date(),
      reference: await BookNumbers.suggestedReference(organisation),
      books_start: await BookNumbers.booksStart(organisation),
      lock_date: organisation.lock_date,
      rates,
    };
  }

  async store(request: EntryRequest) {
    const organisation = this.current.organisation;
    const user = await signedIn(request);
    const checked = await Journal.check(organisation, request.entry(), null);
    const entry = await Journal.save(organisation, user, checked, null);

    return new EntryResource(await entry.load("lines", "recorder", "changer")).status(201);
  }

  async update(request: EntryRequest) {
    const organisation = this.current.organisation;
    const user = await signedIn(request);
    const existing = await this.target(request).firstOrFail();

    Journal.requireNoSource(existing);
    Journal.requireUnlocked(organisation, existing, "changed");

    const checked = await Journal.check(organisation, request.entry(), existing);
    const entry = await Journal.save(organisation, user, checked, existing);

    return new EntryResource(await entry.load("lines", "recorder", "changer"));
  }

  // Removes an entry for good (T5): its amounts come off every account it touched. Not one a document made, nor one in the
  // locked period.
  async destroy(request: Request) {
    await Gate.authorise("record", this.current.organisation);

    const entry = await this.target(request).firstOrFail();

    Journal.requireNoSource(entry);
    Journal.requireUnlocked(this.current.organisation, entry, "deleted");
    await entry.delete();

    return null;
  }

  private target(request: Request) {
    return this.current.organisation.related("entries").where("id", Number(request.route("entry")));
  }
}

async function signedIn(request: Request) {
  const user = await request.user();

  if(!user)
    throw new AuthenticationError();

  return user;
}
