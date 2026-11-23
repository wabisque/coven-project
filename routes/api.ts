import { Response, Route } from "@hex-js/hex";
import PasswordResetLinkController from "#app/Http/Controllers/Auth/PasswordResetLinkController";

// Ledger's API, under `/api` (RouteServiceProvider). Its front end's calls — src/api/stub.ts in mana-project —
// arrive here one by one, the stub leaving as each does.
export default function api() {
  // Sets the XSRF-TOKEN cookie, as Sanctum's /sanctum/csrf-cookie: what Ledger asks first when it has none,
  // before anything that changes something (H17).
  Route.get("/csrf-cookie", () => Response.noContent()).name("csrf-cookie");
  Route.post("/forgot-password", [PasswordResetLinkController, "store"]).name("password.email").middleware("throttle:6,1");
}
