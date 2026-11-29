import { env } from "@hex-js/hex";

// Sessions (H16), as Laravel's config/session.php: kept in the database's `sessions` table, lasting two hours
// unused; the cookie holding a session's id is HttpOnly and SameSite=Lax, and Secure once Ledger is served over
// HTTPS (SESSION_SECURE_COOKIE).
export default {
  driver: env("SESSION_DRIVER", "database"),
  lifetime: env("SESSION_LIFETIME", 120),
  expireOnClose: env("SESSION_EXPIRE_ON_CLOSE", false),
  table: "sessions",
  cookie: env("SESSION_COOKIE", "ledger_session"),
  domain: env("SESSION_DOMAIN", null),
  secure: env("SESSION_SECURE_COOKIE", env("APP_ENV", "production") == "production"),
  sameSite: "lax",
};
