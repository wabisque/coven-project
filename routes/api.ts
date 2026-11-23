import { Response, Route } from "@hex-js/hex";
import AuthenticatedSessionController from "#app/Http/Controllers/Auth/AuthenticatedSessionController";
import EmailVerificationNotificationController from "#app/Http/Controllers/Auth/EmailVerificationNotificationController";
import NewPasswordController from "#app/Http/Controllers/Auth/NewPasswordController";
import PasswordResetLinkController from "#app/Http/Controllers/Auth/PasswordResetLinkController";
import RegisteredUserController from "#app/Http/Controllers/Auth/RegisteredUserController";
import VerifyEmailController from "#app/Http/Controllers/Auth/VerifyEmailController";
import UserController from "#app/Http/Controllers/UserController";
import LoginRequest from "#app/Http/Requests/Auth/LoginRequest";
import NewPasswordRequest from "#app/Http/Requests/Auth/NewPasswordRequest";
import PasswordResetLinkRequest from "#app/Http/Requests/Auth/PasswordResetLinkRequest";
import RegisterRequest from "#app/Http/Requests/Auth/RegisterRequest";

// Ledger's API, under `/api` (RouteServiceProvider). Its front end's calls — src/api/stub.ts in mana-project —
// arrive here one by one, the stub leaving as each does. Signing in and its kin first (A, H23), as Laravel
// Breeze's API routes them.
export default function api() {
  // Sets the XSRF-TOKEN cookie, as Sanctum's /sanctum/csrf-cookie: what Ledger asks first when it has none,
  // before anything that changes something (H17).
  Route.get("/csrf-cookie", () => Response.noContent()).name("csrf-cookie");

  // For someone not signed in (409 for someone who is). Each names its form request after the method (H24),
  // which checks what's sent before the method runs.
  Route.middleware("guest").group(() => {
    Route.post("/register", [RegisteredUserController, "store", RegisterRequest]).name("register");
    Route.post("/login", [AuthenticatedSessionController, "store", LoginRequest]).name("login");
    Route.post("/forgot-password", [PasswordResetLinkController, "store", PasswordResetLinkRequest])
      .name("password.email")
      .middleware("throttle:6,1,forgot");
    Route.post("/reset-password", [NewPasswordController, "store", NewPasswordRequest]).name("password.store");
  });

  // A confirmation link, signed or not (S3).
  Route.post("/verify-email/{id}/{hash}", [VerifyEmailController, "store"])
    .name("verification.verify")
    .whereNumber("id")
    .middleware("signed", "throttle:6,1,verify");

  // For someone signed in (401 otherwise).
  Route.middleware("auth").group(() => {
    Route.get("/user", [UserController, "show"]).name("user");
    Route.post("/logout", [AuthenticatedSessionController, "destroy"]).name("logout");
    Route.post("/email/verification-notification", [EmailVerificationNotificationController, "store"])
      .name("verification.send")
      .middleware("throttle:6,1,resend");
  });
}
