import { createHash, randomBytes } from "node:crypto";
import { DB, Model } from "@hex-js/hex";
import Membership from "#app/Models/Membership";
import Organisation from "#app/Models/Organisation";
import User from "#app/Models/User";

// How many days an invitation lasts (S9), from the day it was sent.
const DAYS = 7;

// An invitation to join an organisation (S9): its email, its role, who sent it, when. Its link carries a token
// of 32 random bytes, given once and kept only as its SHA-256 (H26), so a resend makes a new token and the old
// link is dead.
export default class Invitation extends Model.table("organisation_invitations", {
  casts: { sent_at: "datetime" },
}) {
  readonly relations = {
    organisation: this.belongsTo(() => Organisation),
    inviter: this.belongsTo(() => User, { foreignKey: "invited_by" }),
  };

  // A new invitation, and the token for its link — the only time it's known.
  static async issue(organisation: Organisation, inviter: User, email: string, role: Invitation["role"]) {
    const token = newToken();
    const invitation = await Invitation.create({
      organisation_id: organisation.id,
      email,
      role,
      invited_by: inviter.id,
      token: hashOf(token),
      sent_at: new Date(),
    });

    return { invitation, token };
  }

  // The invitation a link's token is of, or null: expired or not.
  static byToken(token: string) {
    return Invitation.where("token", hashOf(token)).first();
  }

  // Sends it again: a new token, the old link dead, and seven days more. Who sent it stays.
  async renew() {
    const token = newToken();

    await this.update({ token: hashOf(token), sent_at: new Date() });

    return token;
  }

  // The day it stops working.
  get expiresAt() {
    return new Date(this.sent_at.getTime() + DAYS * 24 * 60 * 60 * 1000);
  }

  get expired() {
    return this.expiresAt.getTime() <= Date.now();
  }

  // Puts the user in its organisation with its role — unless they're in it already — and working in it (S12). The
  // invitation's used up by whoever calls this, in the same transaction.
  async admit(user: User) {
    if(!await Membership.of(user, this.organisation_id))
      await Membership.create({ organisation_id: this.organisation_id, user_id: user.id, role: this.role });

    await user.update({ current_organisation_id: this.organisation_id });
  }

  // Uses it up for the user and puts them in its organisation: both or neither, and false if someone else used it
  // up first, so two accepting at once make one membership.
  redeem(user: User): Promise<boolean> {
    return DB.transaction(async () => {
      if(await Invitation.where("id", this.id).delete() == 0)
        return false;

      await this.admit(user);

      return true;
    });
  }

  // Whether it's for the email, whatever its case.
  isFor(email: string) {
    return this.email.toLowerCase() == email.trim().toLowerCase();
  }
}

function newToken() {
  return randomBytes(32).toString("hex");
}

function hashOf(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
