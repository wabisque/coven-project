import type { Request } from "@hex-js/hex";
import { Auth, AuthenticationError } from "@hex-js/hex";
import LoginRequest from "#app/Http/Requests/Auth/LoginRequest";
import UserResource from "#app/Http/Resources/UserResource";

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

// The user a request has signed in.
async function signedIn(request: Request) {
  const user = await request.user();

  if(!user)
    throw new AuthenticationError();

  return user;
}
