import type MembershipPolicy from "#app/Policies/MembershipPolicy";
import type OrganisationPolicy from "#app/Policies/OrganisationPolicy";
import User from "#app/Models/User";

// Authentication (H20), as Laravel's config/auth.php: Ledger's users sign in through the session (the `web`
// guard), found by the User model; a password hashed at an old cost is hashed again as its user signs in. Their
// reset links' tokens (H22) last 60 minutes, and another can be asked for after a minute.
export default {
  defaults: { guard: "web", passwords: "users" },
  guards: {
    web: { driver: "session", provider: "users" },
  },
  providers: {
    users: { driver: "model", model: User },
  },
  passwords: {
    users: { provider: "users", table: "password_reset_tokens", expire: 60, throttle: 60 },
  },
  rehashOnLogin: true,
};

// Who request.user() and Auth.user() are, and whose columns Auth.attempt() takes; and the policies the Gate asks
// (H25), each for its model.
declare module "@hex-js/hex" {
  interface HexAuth {
    user: User;
    policies: [MembershipPolicy, OrganisationPolicy];
  }
}
