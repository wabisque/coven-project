import type { Request } from "@hex-js/hex";
import { Hash, Password, ValidationError } from "@hex-js/hex";

// Setting a new password from a reset link (A5; the stub's resetPassword()), as Laravel's NewPasswordController:
// the link's token and email, and a new password of 8 characters or more, confirmed. When the token is theirs
// and hasn't expired, the password changes — signing every session of theirs out (H20) — and the token's gone;
// 204. Otherwise 422, saying why, on `email`, as Laravel's does.
export default class NewPasswordController {
  async store(request: Request) {
    const { token, email, password } = await request.validate({
      token: "required|string",
      email: "required|string|email",
      password: "required|string|min:8|confirmed",
    });
    const status = await Password.reset({ email, token, password }, async (user, chosen) => {
      await user.update({ password: await Hash.make(chosen) });
    });

    if(status != Password.PASSWORD_RESET)
      throw new ValidationError({ email: [Password.messages[status]] });

    return null;
  }
}
