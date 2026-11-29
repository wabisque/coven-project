import type { Request } from "@hex-js/hex";
import { Auth } from "@hex-js/hex";
import LoginRequest from "#app/Http/Requests/Auth/LoginRequest";
import UserResource from "#app/Http/Resources/UserResource";
import { signedIn } from "#app/Http/internal";

// Signing in and out (A8; the stub's signIn() and the session's signOut()), as Laravel's
// AuthenticatedSessionController: LoginRequest checks the email and password (H24); signed in, the user as the
// API has them. Signing out empties the session, with a new CSRF token.
export default class AuthenticatedSessionController {
  static readonly requests = { store: LoginRequest };

  async store(request: LoginRequest) {
    await request.authenticate();

    return new UserResource(await (await signedIn(request)).withOrganisations());
  }

  async destroy(request: Request) {
    await Auth.logout();
    request.session().invalidate();

    return null;
  }
}

