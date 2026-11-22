import User from "#app/Models/User";

// Authentication (H20), as Laravel's config/auth.php: Ledger's users sign in through the session (the `web`
// guard), found by the User model; a password hashed at an old cost is hashed again as its user signs in.
export default {
  defaults: { guard: "web" },
  guards: {
    web: { driver: "session", provider: "users" },
  },
  providers: {
    users: { driver: "model", model: User },
  },
  rehashOnLogin: true,
};

// Who request.user() and Auth.user() are, and whose columns Auth.attempt() takes.
declare module "@hex-js/hex" {
  interface HexAuth {
    user: User;
  }
}
