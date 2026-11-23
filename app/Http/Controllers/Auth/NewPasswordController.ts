import { Hash, Password, ValidationError } from "@hex-js/hex";
import NewPasswordRequest from "#app/Http/Requests/Auth/NewPasswordRequest";

// Setting a new password from a reset link (A5; the stub's resetPassword()), as Laravel's NewPasswordController:
// the link's token and email, and a new password (NewPasswordRequest, H24). When the token is theirs
// and hasn't expired, the password changes — signing every session of theirs out (H20) — and the token's gone;
// 204. Otherwise 422, saying why, on `email`, as Laravel's does.
export default class NewPasswordController {
  static readonly requests = { store: NewPasswordRequest };

  async store(request: NewPasswordRequest) {
    const { token, email, password } = request.validated();
    const status = await Password.reset({ email, token, password }, async (user, chosen) => {
      await user.update({ password: await Hash.make(chosen) });
    });

    if(status != Password.PASSWORD_RESET)
      throw new ValidationError({ email: [Password.messages[status]] });

    return null;
  }
}
