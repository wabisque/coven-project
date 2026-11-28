import { DB, HttpError, ValidationError } from "@hex-js/hex";
import type Document from "#app/Models/Document";
import type DocumentLine from "#app/Models/DocumentLine";
import Entry from "#app/Models/Entry";
import EntryLine from "#app/Models/EntryLine";
import type Organisation from "#app/Models/Organisation";
import type User from "#app/Models/User";
import BookNumbers from "#app/Support/BookNumbers";
import DocumentSides from "#app/Support/DocumentSides";
import Documents from "#app/Support/Documents";
import Journal from "#app/Support/Journal";
import type { DocumentKind, PaymentInput } from "#app/Support/internal";

// Payments on invoices and bills (I7; the stub's recordPayment(), removePayment() and paymentAccount()): a payment is an
// entry, numbered as the journal's are (S8), marked as a payment on its document so that it settles that one first. For an
// invoice the account is debited and Accounts receivable credited; for a bill Accounts payable is debited and the account
// credited — the contact named. A payment is for the whole of what's owed or part of it, never more: a larger one is entered
// in the journal, where it settles the contact's oldest documents first.
export default class Payments {
  // Records a payment on a document in the books: a date not before the document's nor in the locked period (S7); an amount
  // above 0 and no more than what's owed on it; a cash or bank account in the base currency (I4) that isn't archived; and an
  // optional reference.
  static async record(organisation: Organisation, user: User, kind: DocumentKind, document: Document & { readonly lines: readonly DocumentLine[] }, input: PaymentInput): Promise<Entry> {
    const side = DocumentSides.of(kind);
    const owed = await Documents.owed(organisation, kind, document);
    const account = input.account_id ? await organisation.related("accounts").where("id", input.account_id).first() : null;
    const reference = input.reference.trim();

    if(document.isDraft)
      throw new HttpError(422, `${capital(side.issue)} the ${side.noun} before recording a payment on it.`);

    if(document.voided_at !== null)
      throw new HttpError(422, `${document.number} is void.`);

    if(owed <= 0)
      throw new HttpError(422, `Nothing is owed on ${document.number}.`);

    if(!Journal.isDay(input.date))
      throw invalid("date", "Enter the day it was paid.");

    if(input.date < document.date)
      throw invalid("date", `A payment can't be dated before its ${side.noun}.`);

    if(Journal.isLocked(organisation, input.date))
      throw invalid("date", `The books are locked up to ${organisation.lock_date}: date it later.`);

    if(!Number.isInteger(input.amount) || input.amount <= 0)
      throw invalid("amount", "Enter an amount above 0.");

    if(input.amount > owed)
      throw invalid("amount", `Only ${Payments.amountWords(owed)} is owed on ${document.number}. A larger payment goes in Transactions, where it settles the ${side.party}'s oldest ${side.nouns} first.`);

    if(!account || account.sub_type != "Cash and bank" || account.archived)
      throw invalid("account_id", `Choose the cash or bank account it ${side.paidInto}.`);

    if(account.currency != organisation.currency)
      throw invalid("account_id", kind == "invoice" ? `Payments on invoices go into ${organisation.currency} accounts.` : `Payments on bills come from ${organisation.currency} accounts.`);

    if(reference.length > 60)
      throw invalid("reference", "Keep the reference to 60 characters.");

    const party = await Documents.partyAccount(organisation, kind);
    const contact = await organisation.related("contacts").where("id", document.contact_id).firstOrFail();
    const posting = (debit: boolean) => debit ? { debit: input.amount, credit: 0, base_debit: input.amount, base_credit: 0 } : { debit: 0, credit: input.amount, base_debit: 0, base_credit: input.amount };

    return Journal.save(organisation, user, {
      date: input.date,
      reference: await BookNumbers.suggestedReference(organisation),
      description: side.paymentDescription(contact.name),
      rate: null,
      lines: [
        { account_id: account.id, memo: reference, ...posting(side.debitsParty), contact_id: null, due_date: null },
        { account_id: party.id, memo: document.number ?? "", ...posting(!side.debitsParty), contact_id: document.contact_id, due_date: null },
      ],
    }, null, { source: { type: "payment", id: document.id } });
  }

  // Removes a payment recorded on an invoice or bill (I7), taking its entry out, unless it's in the locked period (S7). The
  // document it was on.
  static async remove(organisation: Organisation, entryId: number): Promise<Document> {
    const entry = await Entry.where("organisation_id", organisation.id).where("id", entryId).where("source_type", "payment").firstOrFail();
    const document = await organisation.related("documents").where("id", entry.source_id ?? 0).firstOrFail();

    Journal.requireUnlocked(organisation, entry, "removed");
    await DB.transaction(async () => entry.delete());

    return document;
  }

  // The cash or bank account the latest payment recorded on a kind's documents went into (or was paid from), for Record
  // payment to start on (I7); null when none has been recorded yet.
  static async latestAccount(organisation: Organisation, kind: DocumentKind): Promise<number | null> {
    const latest = await Entry.query()
      .join("documents", "documents.id", "entries.source_id")
      .where("entries.organisation_id", organisation.id)
      .where("entries.source_type", "payment")
      .where("documents.kind", kind)
      .orderBy("entries.created_at", "desc")
      .orderBy("entries.id", "desc")
      .selectRaw<{ id: number }>("entries.id as id")
      .first();

    if(!latest)
      return null;

    const cash = await EntryLine.query()
      .join("accounts", "accounts.id", "entry_lines.account_id")
      .where("entry_lines.entry_id", latest.id)
      .where("accounts.sub_type", "Cash and bank")
      .orderBy("entry_lines.id")
      .selectRaw<{ account_id: number }>("entry_lines.account_id as account_id")
      .first();

    return cash?.account_id ?? null;
  }

  // The payments recorded on documents, by the document's id, oldest first: each its entry's cash or bank line.
  static async on(organisation: Organisation, documentIds: readonly number[]): Promise<Map<number, Payment[]>> {
    const found = new Map<number, Payment[]>();

    if(!documentIds.length)
      return found;

    const entries = (await organisation.related("entries").where("source_type", "payment").whereIn("source_id", documentIds).with("lines.account", "recorder").orderBy("date").orderBy("id").get()).all();

    for(const entry of entries) {
      const cash = [...entry.lines].sort((a, b) => a.id - b.id).find((line) => line.account?.sub_type == "Cash and bank");
      const payment: Payment = {
        entry_id: entry.id,
        entry_reference: entry.reference,
        date: entry.date,
        amount: (cash?.debit ?? 0) + (cash?.credit ?? 0),
        account_id: cash?.account_id ?? 0,
        account_name: cash?.account?.name ?? "An account that's gone",
        reference: cash?.memo ?? "",
        recorded_by: entry.recorder?.name ?? "Someone who has since left",
      };

      found.set(entry.source_id ?? 0, [...found.get(entry.source_id ?? 0) ?? [], payment]);
    }

    return found;
  }

  // An amount written out for a refusal: "6,649.80".
  static amountWords(amount: number): string {
    return new Intl.NumberFormat("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount / 100);
  }
}

// A payment as a document lists it (I7): its entry (and that entry's reference), when it was paid, how much, the cash or bank
// account it went into, its own reference, and who recorded it.
interface Payment {
  entry_id: number;
  entry_reference: string;
  date: string;
  amount: number;
  account_id: number;
  account_name: string;
  reference: string;
  recorded_by: string;
}

function capital(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function invalid(field: string, message: string) {
  return new ValidationError({ [field]: [message] });
}

