import type { Request } from "@hex-js/hex";
import { Auth, DB, Hash, Mail, QueryError, ValidationError } from "@hex-js/hex";
import UserResource from "#app/Http/Resources/UserResource";
import VerifyEmailMail from "#app/Mail/VerifyEmailMail";
import Organisation from "#app/Models/Organisation";
import User from "#app/Models/User";

// Registering (A1, A6, A7; the stub's register()), as Laravel's RegisteredUserController: a name, an unused
// email, an organisation and its base currency (D5), a password of 8 characters or more, confirmed, and the
// terms agreed to — when, recorded. The organisation is made, theirs (its owner) and the one they work in (S12);
// they're signed in and sent a link to confirm their email, which restricts nothing until then (A2). 201, the
// user as the API has them. Joining by invitation comes with Members.
export default class RegisteredUserController {
  async store(request: Request) {
    const input = await request.validate({
      name: "required|string|max:255",
      email: "required|string|email|max:255",
      organisation: "required|string|max:255",
      currency: "required|string|in:GHS,NGN,USD,EUR,GBP",
      password: "required|string|min:8|confirmed",
      terms: "accepted",
    });

    if(await User.where("email", input.email).exists())
      throw taken();

    const password = await Hash.make(input.password);
    const user = await DB.transaction(async () => {
      const organisation = await Organisation.create({ name: input.organisation, currency: input.currency });
      const made = await User.create({
        name: input.name,
        email: input.email,
        password,
        terms_accepted_at: new Date(),
        current_organisation_id: organisation.id,
      });

      await organisation.related("members").attach(made, { role: "owner" });

      return made;
    }).catch((error: unknown) => {
      throw error instanceof QueryError && error.code == "ER_DUP_ENTRY" ? taken() : error;
    });

    await Mail.to(user).send(VerifyEmailMail.for(user));
    await Auth.login(user);

    return new UserResource(user).status(201);
  }
}

// An email someone else registered with, as Ledger's stub says it — the same between the check and the insert.
function taken() {
  return new ValidationError({ email: ["An account with this email already exists."] });
}
