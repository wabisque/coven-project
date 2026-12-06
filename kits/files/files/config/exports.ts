import { env } from "@coven-js/coven";

// Files the app makes (csv, xlsx and pdf). Each is laid out on a thread of its own (`Threads`), so the app answers others while it's made; these say how many at a time, and how long and how
// much memory one may have before it's stopped and the person asked to choose less. A PDF of 20,000 rows wants about 1 GB, so 1536 MB leaves room — and two at a time on a server with 4 GB or
// more (set EXPORT_WORKERS=1 on less). nginx gives a request 120 seconds, so the time is shorter.
export default {
  workers: env("EXPORT_WORKERS", 2),
  timeout: env("EXPORT_TIMEOUT", 90_000),
  memory: env("EXPORT_MEMORY", 1536),
};
