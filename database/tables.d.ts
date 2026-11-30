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
    sessions: {
      id: string;
      user_id: number | null;
      ip_address: string | null;
      user_agent: string | null;
      payload: string;
      last_activity: number;
    };
  }
}
