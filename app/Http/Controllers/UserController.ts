import type { Request } from "@hex-js/hex";
import { AuthenticationError } from "@hex-js/hex";
import UserResource from "#app/Http/Resources/UserResource";

// The signed-in user (the stub's me()), as the API has them: what Ledger asks for as it starts.
export default class UserController {
  async show(request: Request) {
    const user = await request.user();

    if(!user)
      throw new AuthenticationError();

    return new UserResource(await user.withOrganisations());
  }
}
