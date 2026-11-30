import type { Request } from "@coven-js/coven";
import { AuthenticationError, HttpError, ValidationError } from "@coven-js/coven";

// What the controllers share: the user a request has signed in (or a 401), and the refusals they word the same way.
export async function signedIn(request: Request) {
  const user = await request.user();

  if(!user)
    throw new AuthenticationError();

  return user;
}

export function registrationEmailTaken() {
  return new ValidationError({ email: ["An account with this email already exists."] });
}

export function confirmationLinkInvalid() {
  return new HttpError(403, "This confirmation link isn't valid.");
}

export function confirmationEmailTaken() {
  return new HttpError(409, "Another account uses this email now.");
}

export function profileEmailTaken() {
  return new ValidationError({ email: ["Another account uses this email."] });
}

export function nothingWaiting() {
  return new HttpError(409, "There's no new email waiting.");
}
