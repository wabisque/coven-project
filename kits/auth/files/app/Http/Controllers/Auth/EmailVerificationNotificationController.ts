import type { Request } from "@coven-js/coven";
import { AuthenticationError, Mail } from "@coven-js/coven";
import VerifyEmailMail from "#app/Mail/VerifyEmailMail";

// Sending the confirmation link again (A2's banner's Resend), as Laravel's
// EmailVerificationNotificationController, for the signed-in user: nothing to send once it's confirmed. 204.
export default class EmailVerificationNotificationController {
  async store(request: Request) {
    const user = await request.user();

    if(!user)
      throw new AuthenticationError();

    if(!user.verified)
      await Mail.to(user).queue(VerifyEmailMail.for(user));

    return null;
  }
}
