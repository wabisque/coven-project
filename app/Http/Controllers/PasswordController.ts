import { Auth, Hash, ValidationError } from "@hex-js/hex";
import ChangePasswordRequest from "#app/Http/Requests/Profile/ChangePasswordRequest";
import { signedIn } from "#app/Http/internal";

// Changing the password (S13; the stub's changePassword()), as Laravel Breeze's PasswordController: the current
// one proved, then the new one kept hashed. 204; 422 on `current_password` if it isn't theirs. Every session
// signed in before is signed out when next used (H20), since the guard keeps a fingerprint of the hash; this one
// is signed in again, so it carries on.
export default class PasswordController {
  static readonly requests = { update: ChangePasswordRequest };

  async update(request: ChangePasswordRequest) {
    const user = await signedIn(request);
    const { current_password, password } = request.validated();

    if(!await Hash.check(current_password, user.password))
      throw new ValidationError({ current_password: ["That isn't your current password."] });

    await user.update({ password: await Hash.make(password) });
    await Auth.login(user);

    return null;
  }
}

