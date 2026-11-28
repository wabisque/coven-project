import { FormRequest, ValidationError } from "@hex-js/hex";
import Roles from "#app/Support/Roles";

// A member's new role (S10; the stub's changeRole()): admin, accountant or viewer — ownership is transferred, not
// given as a role.
export default class ChangeRoleRequest extends FormRequest.rules({
  role: "required|string",
}) {
  protected override passedValidation() {
    const { role } = this.validated();

    if(role == "owner")
      throw new ValidationError({ role: ["Ownership is transferred, not given as a role."] });

    if(!(Roles.assignable() as readonly string[]).includes(role))
      throw new ValidationError({ role: ["Choose admin, accountant or viewer."] });
  }
}
