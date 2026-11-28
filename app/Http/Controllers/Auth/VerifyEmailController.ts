import type { Request } from "@hex-js/hex";
import { HttpError, QueryError } from "@hex-js/hex";
import User from "#app/Models/User";

// Confirming an email from its link (A2, H22; the stub's verifyEmail()): Ledger's /verify-email page posts what
// the link carried. Its signature (the `signed` middleware) proves the app sent it, for that user and that email,
// so it confirms whoever opens it, signed in or not (S3). A user or an email that's changed since: 403. Already
// confirmed, or confirmed now: 204.
//
// The link may be for the new email someone asked to change theirs to (S3): then it makes that their email,
// confirmed, and nothing's waiting any more. Someone else having taken it since: 409.
export default class VerifyEmailController {
  async store(_request: Request, params: { id: string; hash: string }) {
    const user = await User.find(Number(params.id));

    if(!user)
      throw notValid();

    if(user.pending_email && user.emailHash(user.pending_email) == params.hash)
      return this.change(user, user.pending_email);

    if(user.emailHash() != params.hash)
      throw notValid();

    if(!user.verified)
      await user.update({ email_verified_at: new Date() });

    return null;
  }

  private async change(user: User, email: string) {
    if(await User.where("email", email).where("id", "!=", user.id).exists())
      throw taken();

    await user.update({ email, pending_email: null, email_verified_at: new Date() }).catch((error: unknown) => {
      throw error instanceof QueryError && error.code == "ER_DUP_ENTRY" ? taken() : error;
    });

    return null;
  }
}

function notValid() {
  return new HttpError(403, "This confirmation link isn't valid.");
}

function taken() {
  return new HttpError(409, "Another account uses this email now.");
}
