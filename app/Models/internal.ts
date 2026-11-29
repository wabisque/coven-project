import { createHash, randomBytes } from "node:crypto";

// How many days an invitation lasts (S9), from the day it was sent.
export const DAYS = 7;

export function newToken() {
  return randomBytes(32).toString("hex");
}

export function hashOf(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
