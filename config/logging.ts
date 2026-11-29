import { env } from "@hex-js/hex";

// Logging (H27), as Laravel's config/logging.php: what the app and its errors write. By default the `stack` of a daily file —
// storage/logs/hex-2026-11-29.log, a file for each day, the last 14 kept — and the console, so errors show as they happen and
// can be read later. LOG_CHANNEL names another (`single`, `daily`, `stderr`), LOG_LEVEL the least serious that's written
// (emergency, alert, critical, error, warning, notice, info, debug), LOG_DAILY_DAYS how many days' files to keep. The tests
// keep records in memory (`array`) instead.
export default {
  default: env("LOG_CHANNEL", "stack"),
  channels: {
    stack: { driver: "stack", channels: ["daily", "stderr"] },
    single: { driver: "single", path: "storage/logs/hex.log", level: env("LOG_LEVEL", "debug") },
    daily: { driver: "daily", path: "storage/logs/hex.log", days: env("LOG_DAILY_DAYS", 14), level: env("LOG_LEVEL", "debug") },
    stderr: { driver: "stderr", level: env("LOG_LEVEL", "debug") },
    array: { driver: "array", level: "debug" },
    null: { driver: "null" },
  },
};
