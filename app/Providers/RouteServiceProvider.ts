import { Router, ServiceProvider } from "@hex-js/hex";
import api from "#routes/api";

// The app's routes, as Laravel's RouteServiceProvider: routes/api.ts under `/api`, its route names under
// `api.`, through the `api` middleware group (empty for now; sessions and auth will join it).
export default class RouteServiceProvider extends ServiceProvider {
  override boot() {
    const router = this.app.make(Router);

    router.middlewareGroup("api", []);
    router.prefix("/api").name("api.").middleware("api").group(api);
  }
}
