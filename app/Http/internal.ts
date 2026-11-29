import type { Request } from "@hex-js/hex";
import { AuthenticationError, ValidationError, HttpError } from "@hex-js/hex";
import Invitation from "#app/Models/Invitation";
import type User from "#app/Models/User";

// The user a request has signed in.
export async function signedIn(request: Request) {
  const user = await request.user();

  if(!user)
    throw new AuthenticationError();

  return user;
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

// An email someone else registered with, as Ledger's stub says it — the same between the check and the insert.
export function registrationEmailTaken() {
  return new ValidationError({ email: ["An account with this email already exists."] });
}

export function confirmationLinkInvalid() {
  return new HttpError(403, "This confirmation link isn't valid.");
}

export function confirmationEmailTaken() {
  return new HttpError(409, "Another account uses this email now.");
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

export const MOST_NOTIFICATIONS_PER_PAGE = 50;

export function notificationNotFound() {
  return new HttpError(404, "That notification isn't there.");
}

// How many of an account's entries a page holds (T8).
export const PER_PAGE = 25;

export function isNextNumber(number: number): boolean {
  return Number.isInteger(number) && number >= 1;
}

export function invitedAlready() {
  return new ValidationError({ email: ["This email has been invited already: resend that invitation instead."] });
}

// An organisation's reports (P1–P12; the stub's profitAndLoss(), balanceSheet(), trialBalance() and generalLedger()): read
// by everyone in it, a viewer too, and worked out from the entries, so there's nothing to change. A report covers a period
// — a preset following the fiscal year, or a custom `from` and `to` — or is as at a day (`as_at`, today if none), and may be
// compared with the period or month before, or the same one last year (`compare`). What isn't asked for is the default; what
// isn't a period, a day or a comparison is refused, on its field.
// How many lines of the general ledger a page has, unless `per_page` says (1 to 500).
export const LEDGER_LINES_PER_PAGE = 100;

export function profileEmailTaken() {
  return new ValidationError({ email: ["Another account uses this email."] });
}

export function nothingWaiting() {
  return new HttpError(409, "There's no new email waiting.");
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

export const TAX_NUMBER = "regex:/^[A-Z0-9-]+$/";

// The most rows a report file may have (H43, H45). A file is made on a thread of its own (`ReportFiles.make()`), so the API answers others meanwhile; what bounds it is the worker's time and
// memory (config/exports.ts) and the wait of the one who asked (nginx gives a request 120 seconds). Measured: a PDF of 5,000 rows takes 1.3 seconds, of 20,000 6, of 30,000 8, with about 30 MB
// of heap for every thousand rows; a workbook of 250,000 rows 20 seconds, a CSV of 250,000 6. Past these the request says what to do instead.
export const MOST_PDF_ROWS = 25_000;
export const MOST_FILE_ROWS = 250_000;

