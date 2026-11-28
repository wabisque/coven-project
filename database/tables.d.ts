// The database's tables, as the query builder knows them: written by Hex from the database, after migrating.
// Write it again when a migration changes a table, rather than editing it.
import type { Default, Generated } from "@hex-js/hex";

declare module "@hex-js/hex" {
  interface HexTables {
    accounts: {
      id: Generated<number>;
      organisation_id: number;
      code: string | null;
      name: string;
      type: "asset" | "liability" | "equity" | "income" | "expense";
      sub_type: string;
      currency: string;
      description: Default<string>;
      cash_flow: "operating" | "investing" | "financing" | null;
      system: Default<number>;
      archived: Default<number>;
      created_at: string | null;
      updated_at: string | null;
    };
    cache: {
      key: string;
      value: string;
      expiration: number;
    };
    contacts: {
      id: Generated<number>;
      organisation_id: number;
      name: string;
      kind: "customer" | "supplier" | "both";
      email: Default<string>;
      phone: Default<string>;
      address: Default<string>;
      tin: Default<string>;
      terms: Default<number>;
      notes: string;
      archived: Default<number>;
      created_at: string | null;
      updated_at: string | null;
    };
    organisation_invitations: {
      id: Generated<number>;
      organisation_id: number;
      email: string;
      role: "admin" | "accountant" | "viewer";
      invited_by: number | null;
      token: string;
      sent_at: string;
      created_at: string | null;
      updated_at: string | null;
    };
    organisation_user: {
      id: Generated<number>;
      organisation_id: number;
      user_id: number;
      role: "owner" | "admin" | "accountant" | "viewer";
      created_at: string | null;
      updated_at: string | null;
    };
    organisations: {
      id: Generated<number>;
      name: string;
      currency: string;
      fiscal_year_start: Default<number>;
      address: Default<string>;
      phone: Default<string>;
      email: Default<string>;
      tin: Default<string>;
      vat_number: Default<string>;
      created_at: string | null;
      updated_at: string | null;
      chart_reviewed_at: string | null;
    };
    password_reset_tokens: {
      email: string;
      token: string;
      created_at: string | null;
    };
    sessions: {
      id: string;
      user_id: number | null;
      ip_address: string | null;
      user_agent: string | null;
      payload: string;
      last_activity: number;
    };
    tax_rates: {
      id: Generated<number>;
      organisation_id: number;
      name: string;
      rate: number;
      account_id: number | null;
      is_default: Default<number>;
      archived: Default<number>;
      created_at: string | null;
      updated_at: string | null;
    };
    users: {
      id: Generated<number>;
      name: string;
      email: string;
      email_verified_at: string | null;
      pending_email: string | null;
      password: string;
      terms_accepted_at: string | null;
      current_organisation_id: number | null;
      created_at: string | null;
      updated_at: string | null;
    };
  }
}
