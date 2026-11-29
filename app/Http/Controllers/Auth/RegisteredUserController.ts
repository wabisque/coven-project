import { Auth, DB, Event, Hash, Log, Mail, QueryError, ValidationError } from "@hex-js/hex";
import InvitationAccepted from "#app/Events/InvitationAccepted";
import RegisterRequest from "#app/Http/Requests/Auth/RegisterRequest";
import UserResource from "#app/Http/Resources/UserResource";
import VerifyEmailMail from "#app/Mail/VerifyEmailMail";
import Invitation from "#app/Models/Invitation";
import Organisation from "#app/Models/Organisation";
import StarterBooks from "#app/Support/StarterBooks";
import User from "#app/Models/User";

// Registering (A1, A6, A7; the stub's register()), as Laravel's RegisteredUserController: what RegisterRequest
// checks (H24), the email one no one has, and when the terms were agreed to, recorded. The organisation is made, theirs (its owner) and the one they work in (S12);
// they're signed in and sent a link to confirm their email, which restricts nothing until then (A2); if the mail can't be sent, they're registered all the same, the failure logged (H27), and the link can be sent again. 201, the
// user as the API has them. With an invitation's token (S9) they join its organisation alone, in its role, and
// work in it, with no organisation of their own; its link went to their email, so it's confirmed.
export default class RegisteredUserController {
  static readonly requests = { store: RegisterRequest };

  async store(request: RegisterRequest) {
    const input = request.validated();

    if(await User.where("email", input.email).exists())
      throw taken();

    if(input.invitation)
      return this.join(request, await invited(input.invitation, input.email));

    const password = await Hash.make(input.password);
    const user = await DB.transaction(async () => {
      const organisation = await Organisation.create({ name: input.organisation!, currency: input.currency! });
      const made = await User.create({
        name: input.name,
        email: input.email,
        password,
        terms_accepted_at: new Date(),
        current_organisation_id: organisation.id,
      });

      await organisation.related("members").attach(made, { role: "owner" });
      await StarterBooks.start(organisation);

      return made;
    }).catch((error: unknown) => {
      throw error instanceof QueryError && error.code == "ER_DUP_ENTRY" ? taken() : error;
    });

    // A mail server that's down can't undo the account: they're registered, and signed in, and can have the link sent again.
    await Mail.to(user).queue(VerifyEmailMail.for(user)).catch((error: unknown) => {
      Log.error(`The confirmation mail to ${user.email} wasn't sent`, { user: user.id, exception: error });
    });
    await Auth.login(user);

    return new UserResource(await user.withOrganisations()).status(201);
  }

  // Joining by invitation: the account, its email confirmed, in the invitation's organisation alone. The
  // invitation's used up in the same transaction, so two registering with it at once make one account.
  private async join(request: RegisterRequest, invitation: Invitation) {
    const input = request.validated();
    const password = await Hash.make(input.password);
    const user = await DB.transaction(async () => {
      if(await Invitation.where("id", invitation.id).delete() == 0)
        throw invalid("This invitation isn't valid: it may have been revoked or used.");

      const made = await User.create({
        name: input.name,
        email: invitation.email,
        password,
        email_verified_at: new Date(),
        terms_accepted_at: new Date(),
      });

      await invitation.admit(made);

      return made;
    }).catch((error: unknown) => {
      throw error instanceof QueryError && error.code == "ER_DUP_ENTRY" ? taken() : error;
    });

    await Auth.login(user);
    await Event.dispatch(new InvitationAccepted(invitation.organisation_id, invitation.invited_by, user.id, invitation.role));

    return new UserResource(await (await user.refresh()).withOrganisations()).status(201);
  }
}

// The invitation a token is of, for this email: valid, for them, and not expired.
async function invited(token: string, email: string) {
  const invitation = await Invitation.byToken(token);

  if(!invitation)
    throw invalid("This invitation isn't valid: it may have been revoked or used.");

  if(!invitation.isFor(email))
    throw new ValidationError({ email: [`This invitation is for ${invitation.email}.`] });

  if(invitation.expired)
    throw invalid("This invitation has expired.");

  return invitation;
}

function invalid(message: string) {
  return new ValidationError({ invitation: [message] });
}

// An email someone else registered with, as Ledger's stub says it — the same between the check and the insert.
function taken() {
  return new ValidationError({ email: ["An account with this email already exists."] });
}
