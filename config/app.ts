import { env } from "@hex-js/hex";

// The app itself: its name, the environment it runs in (local, testing, production), whether errors show
// their details, the time zone the schedule's times are in (H30), where it's reached, the port server.ts listens on, its key (what signed links are signed with,
// H22: `npm run hex key:generate` sets APP_KEY), and where Ledger's pages are, which emails' links go to.
export default {
  name: env("APP_NAME", "Ledger"),
  env: env("APP_ENV", "production"),
  debug: env("APP_DEBUG", false),
  url: env("APP_URL", "http://localhost:7777"),
  timezone: env("APP_TIMEZONE", "UTC"),
  // The interface server.ts listens on: every one unless APP_HOST says (`127.0.0.1` behind nginx, so only it can reach the API, H42).
  host: env("APP_HOST", null),
  port: env("APP_PORT", 7777),
  key: env("APP_KEY", ""),
  frontendUrl: env("FRONTEND_URL", "http://localhost:5173"),
};
