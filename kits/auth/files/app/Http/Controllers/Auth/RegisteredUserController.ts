import { Auth, Hash, Log, Mail, QueryError } from "@coven-js/coven";
import RegisterRequest from "#app/Http/Requests/Auth/RegisterRequest";
import UserResource from "#app/Http/Resources/UserResource";
import VerifyEmailMail from "#app/Mail/VerifyEmailMail";
import User from "#app/Models/User";
import { registrationEmailTaken } from "#app/Http/internal";

// Registering, as Laravel's RegisteredUserController: what RegisterRequest checks, an email no one has, the account made and signed in, and a link mailed to confirm the email (which
// restricts nothing until you add the `verified` middleware to a route). If the mail can't be sent they're registered all the same, the failure logged, and the link can be sent again.
export default class RegisteredUserController {
  static readonly requests = { store: RegisterRequest };

  async store(request: RegisterRequest) {
    const input = request.validated();

    if(await User.where("email", input.email).exists())
      throw registrationEmailTaken();

    const user = await User.create({ name: input.name, email: input.email, password: await Hash.make(input.password) }).catch((error: unknown) => {
      throw error instanceof QueryError && error.code == "ER_DUP_ENTRY" ? registrationEmailTaken() : error;
    });

    await Mail.to(user).queue(VerifyEmailMail.for(user)).catch((error: unknown) => {
      Log.error(`The confirmation mail to ${user.email} wasn't sent`, { user: user.id, exception: error });
    });
    await Auth.login(user);

    return new UserResource(await user.refresh()).status(201);
  }
}
