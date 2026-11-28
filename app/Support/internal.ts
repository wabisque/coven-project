import type Membership from "#app/Models/Membership";

// A role in an organisation (S5).
export type Role = Membership["role"];

// What a role may do (S5): `manage-members` is the members' and invitations' calls (S9, S10), `transfer-ownership`
// the owner's hand-over, `manage-organisation` its settings and books' (S7, S8, S14), `record` the books' entries.
export type Ability = "manage-members" | "transfer-ownership" | "manage-organisation" | "record";
