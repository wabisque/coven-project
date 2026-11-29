import { env } from "@hex-js/hex";

// Logging (H27), as Laravel's config/logging.php: what the app and its errors write. By default the `stack` of a daily file —
// storage/logs/hex-2026-11-29.log, a file for each day, the last 14 kept — and the console, so errors show as they happen and
// can be read later. LOG_CHANNEL names another (`single`, `daily`, `stderr`), LOG_LEVEL the least serious that's written
// (emergency, alert, critical, error, warning, notice, info, debug), LOG_DAILY_DAYS how many days' files to keep. The tests
// keep records in memory (`array`) instead.
//
// `requests` (H34) is a line for each request once it's answered — `POST /api/register 201 34ms`, with its id (the response's `X-Request-Id`,
// and the id on an error's own record) and the client's address — `info` for a success, `notice` for a refusal, `error` for a failure, and a
// warning for one slower than LOG_SLOW_REQUESTS milliseconds (1000; 0 for none). LOG_REQUESTS=false turns it off; the path that sets the CSRF
// cookie on every page load is left out. Never the query, which may hold a token.
export default {
  default: env("LOG_CHANNEL", "stack"),
  requests: {
    enabled: env("LOG_REQUESTS", true),
    except: ["/api/csrf-cookie", "/up", "/health"],
    slow: env("LOG_SLOW_REQUESTS", 1000),
  },
  channels: {
    stack: { driver: "stack", channels: ["daily", "stderr"] },
    single: { driver: "single", path: "storage/logs/hex.log", level: env("LOG_LEVEL", "debug") },
    daily: { driver: "daily", path: "storage/logs/hex.log", days: env("LOG_DAILY_DAYS", 14), level: env("LOG_LEVEL", "debug") },
    stderr: { driver: "stderr", level: env("LOG_LEVEL", "debug") },
    array: { driver: "array", level: "debug" },
    null: { driver: "null" },
  },
};
