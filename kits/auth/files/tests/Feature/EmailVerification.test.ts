import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import type { MailFake } from "@coven-js/coven";
import { Mail } from "@coven-js/coven";
import { createTestClient, useDatabase } from "@coven-js/testing";
import VerifyEmailMail from "#app/Mail/VerifyEmailMail";
import type User from "#app/Models/User";
import { createApp } from "#bootstrap/app";
import UserFactory from "#database/factories/UserFactory";

// Confirming an email: the link a VerifyEmailMail carries, as the app's /verify-email page posts
// it back; sending it again. Each test rolled back.
const app = createApp();
const client = await createTestClient(app);
let mail: MailFake;

useDatabase(app);
beforeEach(async () => {
  mail = Mail.fake();
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
after(() => client.close());

// What the front end's page posts, from the link mailed to the user.
function postedFrom(url: string) {
  const link = new URL(url).searchParams;

  return `/api/verify-email/${link.get("id")}/${link.get("hash")}?expires=${link.get("expires")}&signature=${link.get("signature")}`;
}

async function unconfirmed(): Promise<User> {
  return UserFactory.new().unverified().create({ email: "kofi@example.test" });
}

test("the link, posted back: 204, the email confirmed, no one signed in", async () => {
  const kofi = await unconfirmed();

  (await client.postJson(postedFrom(VerifyEmailMail.for(kofi).url))).assertNoContent();

  assert.equal((await kofi.fresh())?.verified, true);
});

test("…again: 204, still confirmed", async () => {
  const kofi = await unconfirmed();
  const path = postedFrom(VerifyEmailMail.for(kofi).url);

  (await client.postJson(path)).assertNoContent();
  await client.getJson("/api/csrf-cookie");
  (await client.postJson(path)).assertNoContent();
});

test("a link changed, or expired: 403, nothing confirmed", async () => {
  const kofi = await unconfirmed();
  const path = postedFrom(VerifyEmailMail.for(kofi).url);

  (await client.postJson(path.replace(/expires=\d+/, "expires=9999999999")))
    .assertForbidden()
    .assertJsonPath("message", "Invalid signature.");
  (await client.postJson(path.replace(/signature=\w+/, "signature=0"))).assertForbidden();

  const now = Date.now;

  Date.now = () => now() + 61 * 60_000;

  try {
    (await client.postJson(path)).assertForbidden();
  } finally {
    Date.now = now;
  }

  assert.equal((await kofi.fresh())?.verified, false);
});

test("a link for an email that's changed since: 403", async () => {
  const kofi = await unconfirmed();
  const path = postedFrom(VerifyEmailMail.for(kofi).url);

  await kofi.update({ email: "kofi@elsewhere.test" });

  (await client.postJson(path)).assertForbidden().assertJsonPath("message", "This confirmation link isn't valid.");
});

test("sending it again: for the signed-in user, unless it's confirmed", async () => {
  await unconfirmed();
  await client.postJson("/api/login", { email: "kofi@example.test", password: "password" });

  (await client.postJson("/api/email/verification-notification")).assertNoContent();
  mail.assertQueued(VerifyEmailMail, (_sent, message) => message.to[0]?.address == "kofi@example.test");

  await UserFactory.new().create({ email: "ama@example.test" });
  await client.postJson("/api/logout");
  await client.getJson("/api/csrf-cookie");
  await client.postJson("/api/login", { email: "ama@example.test", password: "password" });

  (await client.postJson("/api/email/verification-notification")).assertNoContent();
  mail.assertQueuedTimes(VerifyEmailMail, 1);
});

test("…signed out: 401", async () => {
  (await client.postJson("/api/email/verification-notification")).assertUnauthorised();
});
