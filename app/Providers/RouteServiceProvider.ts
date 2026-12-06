import { Cors, Router, SecureHeaders, ServiceProvider, StartSession, ValidateCsrfToken } from "@coven-js/coven";
import api from "#routes/api";
// @coven:imports

// The app's routes, as Laravel's RouteServiceProvider: routes/api.ts under `/api`, its route names under `api.`, through the `api` middleware group — a session for each request, and the
// CSRF token checked on what changes things (as Sanctum does for a first-party single-page app on the same origin).
export default class RouteServiceProvider extends ServiceProvider {
  override boot() {
    const router = this.app.make(Router);

    // Around everything, a refused or unmatched request too: CORS for the pages that may call the API (config/cors.ts), and the security headers.
    router.globalMiddleware(Cors, SecureHeaders);
    router.middlewareGroup("api", [StartSession, ValidateCsrfToken]);
    // @coven:middleware
    router.prefix("/api").name("api.").middleware("api").group(api);
  }
}
