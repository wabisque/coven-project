import { env } from "@coven-js/coven";

// The app itself: its name, the environment it runs in (local, testing, production), whether errors show
// their details, the time zone the schedule's times are in, where it's reached, the port server.ts listens on, its key (what signed links are signed with,
// `npm run coven key:generate` sets APP_KEY), and where the front end's pages are, which emails' links go to.
export default {
  name: env("APP_NAME", "Coven Starter"),
  env: env("APP_ENV", "production"),
  debug: env("APP_DEBUG", false),
  url: env("APP_URL", "http://localhost:3000"),
  timezone: env("APP_TIMEZONE", "UTC"),
  // The interface server.ts listens on: every one unless APP_HOST says (`127.0.0.1` behind nginx, so only it can reach the API, H42).
  host: env("APP_HOST", null),
  port: env("APP_PORT", 3000),
  key: env("APP_KEY", ""),
  frontendUrl: env("FRONTEND_URL", "http://localhost:5173"),
};
