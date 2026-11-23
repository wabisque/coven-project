import type { Request } from "@hex-js/hex";
import { HttpError } from "@hex-js/hex";
import User from "#app/Models/User";

// Confirming an email from its link (A2, H22; the stub's verifyEmail()): Ledger's /verify-email page posts what
// the link carried. Its signature (the `signed` middleware) proves the app sent it, for that user and that email,
// so it confirms whoever opens it, signed in or not (S3). A user or an email that's changed since: 403. Already
// confirmed, or confirmed now: 204.
export default class VerifyEmailController {
  async store(_request: Request, params: { id: string; hash: string }) {
    const user = await User.find(Number(params.id));

    if(!user || user.emailHash() != params.hash)
      throw new HttpError(403, "This confirmation link isn't valid.");

    if(!user.verified)
      await user.update({ email_verified_at: new Date() });

    return null;
  }
}
