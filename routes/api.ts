import { Route } from "@hex-js/hex";
import PasswordResetLinkController from "#app/Http/Controllers/Auth/PasswordResetLinkController";

// Ledger's API, under `/api` (RouteServiceProvider). Its front end's calls — src/api/stub.ts in mana-project —
// arrive here one by one, the stub leaving as each does.
export default function api() {
  Route.post("/forgot-password", [PasswordResetLinkController, "store"]).name("password.email");
}
