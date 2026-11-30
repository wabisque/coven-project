// The database's tables, as the query builder knows them: written by Coven from the database, after migrating.
// Write it again when a migration changes a table, rather than editing it.
import type { Generated } from "@coven-js/coven";

declare module "@coven-js/coven" {
  interface CovenTables {
    cache: {
      key: string;
      value: string;
      expiration: number;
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
      role: "admin" | "member";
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
      role: "owner" | "admin" | "member";
      created_at: string | null;
      updated_at: string | null;
    };
    organisations: {
      id: Generated<number>;
      name: string;
      created_at: string | null;
      updated_at: string | null;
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
    users: {
      id: Generated<number>;
      name: string;
      email: string;
      email_verified_at: string | null;
      pending_email: string | null;
      password: string;
      created_at: string | null;
      updated_at: string | null;
      current_organisation_id: number | null;
    };
  }
}
