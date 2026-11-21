import { env } from "@hex-js/hex";

// The app itself: its name, the environment it runs in (local, testing, production), whether errors show
// their details, where it's reached, and the port server.ts listens on.
export default {
  name: env("APP_NAME", "Ledger"),
  env: env("APP_ENV", "production"),
  debug: env("APP_DEBUG", false),
  url: env("APP_URL", "http://localhost:7777"),
  port: env("APP_PORT", 7777),
};
