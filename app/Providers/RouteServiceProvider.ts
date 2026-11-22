import { Router, ServiceProvider, StartSession, ValidateCsrfToken } from "@hex-js/hex";
import api from "#routes/api";

// The app's routes, as Laravel's RouteServiceProvider: routes/api.ts under `/api`, its route names under
// `api.`, through the `api` middleware group — a session for each request (H16), and the CSRF token checked
// on what changes things (H17), as Sanctum does for a first-party SPA: Ledger's pages are on the same origin.
export default class RouteServiceProvider extends ServiceProvider {
  override boot() {
    const router = this.app.make(Router);

    router.middlewareGroup("api", [StartSession, ValidateCsrfToken]);
    router.prefix("/api").name("api.").middleware("api").group(api);
  }
}
