import { env } from "@hex-js/hex";

// Cross-origin requests (H42), as Laravel's config/cors.php: which pages of other origins may call the API from a browser. Ledger's pages and its API share an origin (nginx serves both, and
// Vite's proxy does while developing), so by default none does. CORS_ORIGINS is a list (`https://ledger.example,https://staging.ledger.example`) for a page that's elsewhere; the
// session cookie is then sent with its requests (`supportsCredentials`), which is why the origins are listed and never `*`.
export default {
  paths: ["api/*"],
  allowedOrigins: env("CORS_ORIGINS", ""),
  allowedMethods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
  allowedHeaders: ["Content-Type", "Accept", "X-XSRF-TOKEN", "X-Requested-With"],
  exposedHeaders: ["X-Request-Id", "Content-Disposition"],
  maxAge: 600,
  supportsCredentials: true,
};
