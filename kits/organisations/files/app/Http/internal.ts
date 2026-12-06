import type { Request } from "@coven-js/coven";
import { AuthenticationError, HttpError, ValidationError } from "@coven-js/coven";
import Invitation from "#app/Models/Invitation";
import type User from "#app/Models/User";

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

// The invitation a token is of, for this email: valid, for them, and not expired.
export async function invited(token: string, email: string) {
  const invitation = await Invitation.byToken(token);

  if(!invitation)
    throw invalidInvitation("This invitation isn't valid: it may have been revoked or used.");

  if(!invitation.isFor(email))
    throw new ValidationError({ email: [`This invitation is for ${invitation.email}.`] });

  if(invitation.expired)
    throw invalidInvitation("This invitation has expired.");

  return invitation;
}

export function invalidInvitation(message: string) {
  return new ValidationError({ invitation: [message] });
}

// The invitation the route's token is of.
export async function invitationFound(request: Request) {
  const invitation = await Invitation.byToken(request.route("token") ?? "");

  if(!invitation)
    throw linkInvalid();

  return invitation;
}

// The invitation, if it's for the user: another's isn't theirs to take or leave.
export async function linkInvitationFor(request: Request, user: User) {
  const invitation = await invitationFound(request);

  if(!invitation.isFor(user.email))
    throw new HttpError(403, `This invitation is for ${invitation.email}.`);

  return invitation;
}

export function linkInvalid() {
  return new HttpError(404, "This invitation isn't valid: it may have been revoked or used.");
}

export function invitedAlready() {
  return new ValidationError({ email: ["This email has been invited already: resend that invitation instead."] });
}

export async function userInvitationFor(request: Request, user: User) {
  const invitation = await Invitation.where("id", Number(request.route("invitation"))).first();

  if(!invitation || !invitation.isFor(user.email))
    throw userInvitationNotFound();

  return invitation;
}

export function userInvitationNotFound() {
  return new HttpError(404, "This invitation isn't valid: it may have been revoked or used.");
}

// What a page of notifications holds at most, unless `per_page` asks for fewer.
export const MOST_NOTIFICATIONS_PER_PAGE = 50;

export function notificationNotFound() {
  return new HttpError(404, "That notification isn't there.");
}
