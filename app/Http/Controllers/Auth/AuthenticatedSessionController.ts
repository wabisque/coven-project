import type { Request } from "@hex-js/hex";
import { Auth, AuthenticationError, RateLimiter, ValidationError } from "@hex-js/hex";
import UserResource from "#app/Http/Resources/UserResource";

// Signing in and out (A8; the stub's signIn() and the session's signOut()), as Laravel's
// AuthenticatedSessionController: an email and a password, checked against the user's hash, five wrong tries
// for an email from an address before it waits a minute (H18), as Breeze's LoginRequest; signed in, the user
// as the API has them. Signing out empties the session, with a new CSRF token.
export default class AuthenticatedSessionController {
  async store(request: Request) {
    const { email, password } = await request.validate({
      email: "required|string|email",
      password: "required|string",
    });
    const key = `${email.toLowerCase()}|${request.ip() ?? ""}`;

    if(await RateLimiter.tooManyAttempts(key, 5)) {
      const seconds = await RateLimiter.availableIn(key);

      throw new ValidationError({ email: [`Too many sign-in attempts. Try again in ${seconds} seconds.`] });
    }

    if(!await Auth.attempt({ email, password })) {
      await RateLimiter.hit(key, 60);

      throw new ValidationError({ email: ["Wrong email or password."] });
    }

    await RateLimiter.clear(key);

    return new UserResource(await signedIn(request));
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
