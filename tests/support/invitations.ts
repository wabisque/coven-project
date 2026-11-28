import { createHash } from "node:crypto";
import Invitation from "#app/Models/Invitation";
import type Organisation from "#app/Models/Organisation";
import type User from "#app/Models/User";

// An invitation as the tests need one: made as the app makes them, optionally sent some days ago, with the raw
// token its link carries — which only the mail has, so tests are given it here.
export async function invitation(organisation: Organisation, inviter: User, email: string, role: Invitation["role"] = "viewer", daysAgo = 0) {
  const issued = await Invitation.issue(organisation, inviter, email, role);

  if(daysAgo)
    await issued.invitation.update({ sent_at: new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000) });

  return { invitation: issued.invitation, token: issued.token };
}

// What the table keeps of a token.
export function hashOf(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

// The token in a mailed link.
export function tokenIn(url: string) {
  return new URL(url).searchParams.get("token") ?? "";
}
