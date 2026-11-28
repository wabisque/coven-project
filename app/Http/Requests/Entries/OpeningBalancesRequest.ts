import { FormRequest, Gate } from "@hex-js/hex";
import Organisation from "#app/Models/Organisation";
import type { OpeningInput } from "#app/Support/internal";

// Saving the opening balances (T9; the stub's saveOpeningBalances()): the day the books start, each balance-sheet
// account's balance then (split by contact for Receivables and Payables, K6), and the rate for the one other currency.
// Those who record may ask, checked first, in the stub's words. What's wrong with it OpeningBalances says, in the stub's
// words; the rules here only say what shape it comes in.
export default class OpeningBalancesRequest extends FormRequest.rules({
  date: "nullable|string",
  amounts: "present|array",
  "amounts.*.account_id": "nullable|integer",
  "amounts.*.amount": "nullable|numeric",
  "amounts.*.parties": "nullable|array",
  "amounts.*.parties.*.contact_id": "nullable|integer",
  "amounts.*.parties.*.amount": "nullable|numeric",
  "amounts.*.parties.*.due_date": "nullable|string",
}) {
  override async authorise() {
    await Gate.authorise("record", await Organisation.findOrFail(Number(this.route("organisation"))));

    return true;
  }

  override messages() {
    return {
      "amounts.*.amount.numeric": "Enter each balance like 1,250.50.",
      "amounts.*.parties.*.amount.numeric": "Enter each amount like 1,250.50.",
    };
  }

  // What was sent as OpeningBalances checks it.
  opening(): OpeningInput {
    const amounts = this.input("amounts");
    const rates = this.input("rates");

    return {
      date: String(this.input("date") ?? ""),
      amounts: (Array.isArray(amounts) ? amounts : []).map((one: Record<string, unknown>) => ({
        account_id: Number(one.account_id),
        amount: Number(one.amount ?? 0),
        parties: (Array.isArray(one.parties) ? one.parties : []).map((party: Record<string, unknown>) => ({
          contact_id: Number(party.contact_id),
          amount: Number(party.amount ?? 0),
          due_date: String(party.due_date ?? ""),
        })),
      })),
      rates: typeof rates == "object" && rates !== null ? Object.fromEntries(Object.entries(rates).map(([currency, rate]) => [currency, Number(rate)])) : {},
    };
  }
}
