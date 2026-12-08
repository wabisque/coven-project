import { env } from "@coven-js/coven";

// Cross-origin requests, as Laravel's config/cors.php: which pages of other origins may call the API from a browser. The front end's pages and the API share an origin (nginx serves both, and
// Vite's proxy does while developing), so by default none does. CORS_ORIGINS is a list (`https://app.example.com,https://staging.example.com`) for a page that's elsewhere; the
// session cookie is then sent with its requests (`supportsCredentials`), which is why the origins are listed and never `*`. A client that sends a personal access token (`Authorization: Bearer …`) is let
// through by the same list: without its page's origin here the browser refuses the call before it's made.
export default {
  paths: ["api/*"],
  allowedOrigins: env("CORS_ORIGINS", ""),
  allowedMethods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
  allowedHeaders: ["Content-Type", "Accept", "Authorization", "X-XSRF-TOKEN", "X-Requested-With"],
  exposedHeaders: ["X-Request-Id", "Content-Disposition"],
  maxAge: 600,
  supportsCredentials: true,
};
