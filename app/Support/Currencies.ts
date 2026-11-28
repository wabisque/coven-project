// The base currencies an organisation may choose (D5), by ISO code — Ledger's own list, src/api/stub.ts's
// CURRENCIES — as the validation rule registering, creating an organisation and its settings share. A literal, so a
// request using it in a template string `as const` keeps its input typed.
export default class Currencies {
  static readonly rule = "in:GHS,NGN,USD,EUR,GBP";
}
