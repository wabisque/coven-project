import { Response, Route } from "@hex-js/hex";
import AuthenticatedSessionController from "#app/Http/Controllers/Auth/AuthenticatedSessionController";
import EmailVerificationNotificationController from "#app/Http/Controllers/Auth/EmailVerificationNotificationController";
import NewPasswordController from "#app/Http/Controllers/Auth/NewPasswordController";
import PasswordResetLinkController from "#app/Http/Controllers/Auth/PasswordResetLinkController";
import RegisteredUserController from "#app/Http/Controllers/Auth/RegisteredUserController";
import VerifyEmailController from "#app/Http/Controllers/Auth/VerifyEmailController";
import UserController from "#app/Http/Controllers/UserController";

// Ledger's API, under `/api` (RouteServiceProvider). Its front end's calls — src/api/stub.ts in mana-project —
// arrive here one by one, the stub leaving as each does. Signing in and its kin first (A, H23), as Laravel
// Breeze's API routes them.
export default function api() {
  // Sets the XSRF-TOKEN cookie, as Sanctum's /sanctum/csrf-cookie: what Ledger asks first when it has none,
  // before anything that changes something (H17).
  Route.get("/csrf-cookie", () => Response.noContent()).name("csrf-cookie");

  // For someone not signed in (409 for someone who is).
  Route.middleware("guest").group((router) => {
    router.post("/register", [RegisteredUserController, "store"]).name("register");
    router.post("/login", [AuthenticatedSessionController, "store"]).name("login");
    router.post("/forgot-password", [PasswordResetLinkController, "store"])
      .name("password.email")
      .middleware("throttle:6,1,forgot");
    router.post("/reset-password", [NewPasswordController, "store"]).name("password.store");
  });

  // A confirmation link, signed or not (S3).
  Route.post("/verify-email/{id}/{hash}", [VerifyEmailController, "store"])
    .name("verification.verify")
    .whereNumber("id")
    .middleware("signed", "throttle:6,1,verify");

  // For someone signed in (401 otherwise).
  Route.middleware("auth").group((router) => {
    router.get("/user", [UserController, "show"]).name("user");
    router.post("/logout", [AuthenticatedSessionController, "destroy"]).name("logout");
    router.post("/email/verification-notification", [EmailVerificationNotificationController, "store"])
      .name("verification.send")
      .middleware("throttle:6,1,resend");
  });
}
