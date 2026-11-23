import { Auth, FormRequest, RateLimiter, rules, ValidationError } from "@hex-js/hex";

// Signing in (A8; the stub's signIn()), as Laravel Breeze's LoginRequest: an email and a password, checked
// against the user's hash; five wrong tries for an email from an address, and it waits a minute (H18).
export default class LoginRequest extends FormRequest {
  rules() {
    return rules({
      email: "required|string|email",
      password: "required|string",
    });
  }

  // Signs them in by their email and password, or says why not, on `email`, as Breeze's authenticate(). Its
  // input is read as Breeze reads it, with string(): it has passed by now, and inside the class validated()
  // can't be typed, `this` being whichever class extends it.
  async authenticate() {
    const email = this.string("email");
    const password = this.string("password");
    const key = this.throttleKey();

    if(await RateLimiter.tooManyAttempts(key, 5)) {
      const seconds = await RateLimiter.availableIn(key);

      throw new ValidationError({ email: [`Too many sign-in attempts. Try again in ${seconds} seconds.`] });
    }

    if(!await Auth.attempt({ email, password })) {
      await RateLimiter.hit(key, 60);

      throw new ValidationError({ email: ["Wrong email or password."] });
    }

    await RateLimiter.clear(key);
  }

  // What wrong tries are counted by: the email, whatever its case, from the address it's tried from.
  private throttleKey() {
    return `${this.string("email").toLowerCase()}|${this.ip() ?? ""}`;
  }
}
