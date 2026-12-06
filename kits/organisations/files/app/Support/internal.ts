import type Membership from "#app/Models/Membership";

// A role in an organisation.
export type Role = Membership["role"];

// What a role may do: `manage-members` is the members' and invitations' calls, `transfer-ownership` the owner's hand-over, `manage-organisation` its settings.
export type Ability = "manage-members" | "transfer-ownership" | "manage-organisation";

// The roles, fixed in code: each ability and the roles that have it. Policies ask it, and nothing else says who may do what. Add an ability, or a role (in the migration too), as your app needs.
export const HAVING: Readonly<Record<Ability, readonly Role[]>> = {
  "manage-members": ["owner", "admin"],
  "transfer-ownership": ["owner"],
  "manage-organisation": ["owner", "admin"],
};
