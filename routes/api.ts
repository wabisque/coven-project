import { Response, Route } from "@hex-js/hex";
import AuthenticatedSessionController from "#app/Http/Controllers/Auth/AuthenticatedSessionController";
import EmailVerificationNotificationController from "#app/Http/Controllers/Auth/EmailVerificationNotificationController";
import MemberController from "#app/Http/Controllers/Organisations/MemberController";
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

  // For someone not signed in (409 for someone who is). Each controller names the form request its method
  // takes (H24), which checks what's sent before the method runs.
  Route.middleware("guest").group(() => {
    Route.post("/register", [RegisteredUserController, "store"]).name("register");
    Route.post("/login", [AuthenticatedSessionController, "store"]).name("login");
    Route.post("/forgot-password", [PasswordResetLinkController, "store"])
      .name("password.email")
      .middleware("throttle:6,1,forgot");
    Route.post("/reset-password", [NewPasswordController, "store"]).name("password.store");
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

  // For a member of the organisation in the path (404 for anyone else), whose role the request has (H26): what
  // acts on an organisation — its members and invitations (S5, S9, S10), then its settings and books — comes here.
  Route.middleware("auth", "organisation").prefix("/organisations/{organisation}").where({ organisation: "[0-9]+" }).group(() => {
    // Its members (S5, S10), each by their user's id.
    Route.get("/members", [MemberController, "index"]).name("organisations.members.index");
    Route.patch("/members/{user}", [MemberController, "update"]).name("organisations.members.update").whereNumber("user");
    Route.delete("/members/{user}", [MemberController, "destroy"]).name("organisations.members.destroy").whereNumber("user");
    Route.post("/members/{user}/ownership", [MemberController, "transfer"]).name("organisations.members.transfer").whereNumber("user");
    // The signed-in user's own place in it: leaving.
    Route.delete("/membership", [MemberController, "leave"]).name("organisations.membership.destroy");
  });
}
