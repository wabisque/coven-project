import type { Request } from "@hex-js/hex";
import { AuthenticationError, HttpError, Mail, QueryError, ValidationError } from "@hex-js/hex";
import UpdateProfileRequest from "#app/Http/Requests/Profile/UpdateProfileRequest";
import UserResource from "#app/Http/Resources/UserResource";
import VerifyEmailMail from "#app/Mail/VerifyEmailMail";
import User from "#app/Models/User";

// Profile (S13; the stub's updateProfile(), resendEmailChange() and cancelEmailChange()): the signed-in user's
// name, and an email — a new one isn't theirs until its link is opened (S3), so it waits as `pending_email`, the
// old one signing in meanwhile, and the link goes to the new address (VerifyEmailController makes it theirs).
export default class ProfileController {
  static readonly requests = { update: UpdateProfileRequest };

  // Saves the name; a different email waits for its link, mailed now. The user as the API has them. 422 on
  // `email` for one another account has.
  async update(request: UpdateProfileRequest) {
    const user = await signedIn(request);
    const { name, email } = request.validated();

    if(email == user.email)
      await user.update({ name });
    else {
      if(await User.where("email", email).where("id", "!=", user.id).exists())
        throw taken();

      await user.update({ name, pending_email: email }).catch((error: unknown) => {
        throw error instanceof QueryError && error.code == "ER_DUP_ENTRY" ? taken() : error;
      });
      await Mail.to(email).queue(VerifyEmailMail.for(user, email));
    }

    return new UserResource(await user.withOrganisations());
  }

  // The link to the new email again, with 60 minutes more. 204; 409 with nothing waiting.
  async resend(request: Request) {
    const user = await signedIn(request);

    if(!user.pending_email)
      throw nothingWaiting();

    await Mail.to(user.pending_email).queue(VerifyEmailMail.for(user, user.pending_email));

    return null;
  }

  // No change after all: the new email forgotten, its link worth nothing. The user as the API has them.
  async cancel(request: Request) {
    const user = await signedIn(request);

    await user.update({ pending_email: null });

    return new UserResource(await user.withOrganisations());
  }
}

function taken() {
  return new ValidationError({ email: ["Another account uses this email."] });
}

function nothingWaiting() {
  return new HttpError(409, "There's no new email waiting.");
}

async function signedIn(request: Request) {
  const user = await request.user();

  if(!user)
    throw new AuthenticationError();

  return user;
}
