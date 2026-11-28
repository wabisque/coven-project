import type { Ability, Role } from "#app/Support/internal";

// Ledger's roles, fixed in code (S5, H25): each ability and the roles that have it. Policies ask it, and nothing
// else says who may do what.
const HAVING: Readonly<Record<Ability, readonly Role[]>> = {
  "manage-members": ["owner", "admin"],
  "transfer-ownership": ["owner"],
  "manage-organisation": ["owner", "admin"],
  // Everyone but viewers.
  record: ["owner", "admin", "accountant"],
};

export default class Roles {
  // Whether the role has the ability.
  static can(role: Role, ability: Ability): boolean {
    return HAVING[ability].includes(role);
  }

  // The roles an invitation or a role change may give: ownership is transferred, not given (S10).
  static assignable(): readonly Role[] {
    return ["admin", "accountant", "viewer"];
  }
}
