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
    credit_note_lines: {
      id: Generated<number>;
      credit_note_id: number;
      position: number;
      line: number;
      description: string;
      account_id: number;
      quantity: string;
      price: number;
      tax_rate_id: number;
    };
    credit_notes: {
      id: Generated<number>;
      organisation_id: number;
      kind: string;
      number: string;
      document_id: number;
      contact_id: number;
      date: string;
      reason: string;
      prices_include_tax: Default<number>;
      entry_id: number | null;
      issued_by: number | null;
      issued_at: string | null;
      voided_by: number | null;
      voided_at: string | null;
      created_at: string | null;
      updated_at: string | null;
    };
    document_lines: {
      id: Generated<number>;
      document_id: number;
      position: number;
      description: string;
      account_id: number;
      quantity: string;
      price: number;
      tax_rate_id: number;
    };
    documents: {
      id: Generated<number>;
      organisation_id: number;
      kind: string;
      number: string | null;
      contact_id: number;
      date: string;
      due_date: string;
      prices_include_tax: Default<number>;
      notes: string | null;
      entry_id: number | null;
      created_by: number | null;
      issued_by: number | null;
      issued_at: string | null;
      changed_by: number | null;
      changed_at: string | null;
      voided_by: number | null;
      voided_at: string | null;
      sent_by: number | null;
      sent_at: string | null;
      created_at: string | null;
      updated_at: string | null;
    };
    entries: {
      id: Generated<number>;
      organisation_id: number;
      date: string;
      reference: string;
      description: string;
      rate: string | null;
      is_opening: Default<number>;
      source_type: string | null;
      source_id: number | null;
      recorded_by: number | null;
      changed_by: number | null;
      changed_at: string | null;
      created_at: string | null;
      updated_at: string | null;
    };
    entry_lines: {
      id: Generated<number>;
      entry_id: number;
      organisation_id: number;
      account_id: number;
      contact_id: number | null;
      due_date: string | null;
      memo: Default<string>;
      debit: Default<number>;
      credit: Default<number>;
      base_debit: Default<number>;
      base_credit: Default<number>;
    };
    failed_jobs: {
      id: Generated<number>;
      uuid: string;
      connection: string;
      queue: string;
      payload: string;
      exception: string;
      failed_at: number;
    };
    jobs: {
      id: Generated<number>;
      queue: string;
      payload: string;
      attempts: number;
      reserved_at: number | null;
      available_at: number;
      created_at: number;
    };
    notifications: {
      id: string;
      type: string;
      notifiable_type: string;
      notifiable_id: number;
      data: string;
      read_at: string | null;
      created_at: string;
      updated_at: string;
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
      reference_prefix: Default<string>;
      next_reference: number | null;
      invoice_prefix: Default<string>;
      next_invoice: number | null;
      credit_note_prefix: Default<string>;
      next_credit_note: number | null;
      lock_date: string | null;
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
