import type { Request } from "@coven-js/coven";
import UserResource from "#app/Http/Resources/UserResource";
import { signedIn } from "#app/Http/internal";

// The signed-in user (`GET /api/user`), as the API has them: what a front end asks for as it starts.
export default class UserController {
  async show(request: Request) {
    return new UserResource(await (await signedIn(request)).withOrganisations());
  }
}
