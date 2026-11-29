import type { Ability, Role } from "#app/Support/internal";
import { HAVING } from "#app/Support/internal";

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
