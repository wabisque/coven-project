import { env } from "@hex-js/hex";

// Queues (H28), as Laravel's config/queue.php: work done later, by a worker (`npm run hex queue:work`), not in the request —
// mail first (every confirmation, reset and invitation is queued). QUEUE_CONNECTION says where it waits: `sync` runs it as it's
// queued, in the request, which needs nothing set up and is what the tests and a first run use; `database` keeps it in the `jobs`
// table (`npm run hex make:queue-table`, then `migrate`), for a worker to run, a mail server's slowness no longer the
// request's, a failure tried again (a mail three times, after 10 seconds and then 60) and, if it still fails, kept in
// `failed_jobs` (`queue:failed`, `queue:retry`). Jobs of the app's own go in app/Jobs, and queued listeners in app/Listeners, where the worker finds them.
export default {
  default: env("QUEUE_CONNECTION", "sync"),
  connections: {
    sync: { driver: "sync" },
    database: { driver: "database", table: "jobs", queue: "default", retryAfter: env("QUEUE_RETRY_AFTER", 90) },
    array: { driver: "array" },
  },
  failed: { driver: "database", table: "failed_jobs" },
  paths: ["app/Jobs", "app/Listeners"],
};
