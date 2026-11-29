import type { AccountType, CashFlowClass } from "#app/Support/internal";
import { TYPES } from "#app/Support/internal";

export default class AccountTypes {
  // The types in the order a trial balance lists them.
  static readonly order: readonly AccountType[] = ["asset", "liability", "equity", "income", "expense"];

  // The sub-types of a type.
  static subTypes(type: AccountType): readonly string[] {
    return TYPES[type].subTypes;
  }

  // Whether an account of the type may be kept in a currency of its own (G7): assets and liabilities.
  static foreignCurrency(type: AccountType): boolean {
    return TYPES[type].foreignCurrency;
  }

  // Where a sub-type's cash goes in the cash flow statement (P11): fixed assets are investing, loans and equity
  // financing, the rest operating.
  static cashFlowBySubType(type: AccountType, subType: string): CashFlowClass {
    if(subType == "Fixed assets")
      return "investing";

    return subType == "Loans" || type == "equity" ? "financing" : "operating";
  }

  // Whether an account's class can be chosen (G4, amended): a balance-sheet account that isn't cash or bank. Income
  // and expenses are always operating.
  static choosesCashFlow(type: AccountType, subType: string): boolean {
    return (type == "asset" || type == "liability" || type == "equity") && subType != "Cash and bank";
  }
}
