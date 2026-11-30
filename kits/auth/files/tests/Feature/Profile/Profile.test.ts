import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import type { MailFake } from "@coven-js/coven";
import { Mail } from "@coven-js/coven";
import { createTestClient, useDatabase } from "@coven-js/testing";
import VerifyEmailMail from "#app/Mail/VerifyEmailMail";
import User from "#app/Models/User";
import { createApp } from "#bootstrap/app";
import UserFactory from "#database/factories/UserFactory";

// Profile: PATCH /api/user, a new email's link sent again or given up — POST /api/user/email/resend,
// DELETE /api/user/email/pending — and the link opened (POST /api/verify-email/{id}/{hash}), which makes it theirs.
// Each test rolled back.
const app = createApp();
const client = await createTestClient(app);
let mail: MailFake;

useDatabase(app);
beforeEach(async () => {
  mail = Mail.fake();
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
after(() => client.close());

async function signedInAma() {
  const ama = await UserFactory.new().create({ name: "Ama Owusu", email: "ama@example.test" });

  (await client.postJson("/api/login", { email: ama.email, password: "password" })).assertOk();

  return ama;
}

// What the front end's page posts, from the link mailed.
function postedFrom(url: string) {
  const link = new URL(url).searchParams;

  return `/api/verify-email/${link.get("id")}/${link.get("hash")}?expires=${link.get("expires")}&signature=${link.get("signature")}`;
}

test("only someone signed in", async () => {
  (await client.patchJson("/api/user", { name: "Ama", email: "ama@example.test" })).assertUnauthorised();
  (await client.postJson("/api/user/email/resend")).assertUnauthorised();
  (await client.deleteJson("/api/user/email/pending")).assertUnauthorised();
});

test("a new name applies at once, the email as it was: the user, nothing mailed", async () => {
  const ama = await signedInAma();

  (await client.patchJson("/api/user", { name: "  Ama Owusu-Boateng ", email: " AMA@example.test" }))
    .assertOk()
    .assertJsonPath("name", "Ama Owusu-Boateng")
    .assertJsonPath("email", "ama@example.test")
    .assertJsonPath("pending_email", null);
  assert.equal((await ama.fresh())?.name, "Ama Owusu-Boateng");
  assert.equal(mail.queued(VerifyEmailMail).length, 0);
});

test("a new email waits: the old one stays, the new one is mailed its link, lower-cased", async () => {
  const ama = await signedInAma();

  (await client.patchJson("/api/user", { name: "Ama Owusu", email: " AMA.Owusu@Gmail.com " }))
    .assertOk()
    .assertJsonPath("email", "ama@example.test")
    .assertJsonPath("pending_email", "ama.owusu@gmail.com");

  const fresh = await ama.fresh();

  assert.equal(fresh?.email, "ama@example.test");
  assert.equal(fresh?.pending_email, "ama.owusu@gmail.com");

  const [sent] = mail.queued(VerifyEmailMail);

  assert.equal(mail.queued(VerifyEmailMail).length, 1);
  assert.equal(sent?.changing, true);
  assert.deepEqual(mail.queuedMail.map(({ message }) => message.to[0]?.address), ["ama.owusu@gmail.com"]);
});

test("the link, opened: the new email is theirs, confirmed, nothing waiting — by anyone, signed in or not", async () => {
  const ama = await signedInAma();

  await client.patchJson("/api/user", { name: "Ama Owusu", email: "ama.owusu@gmail.com" });

  const path = postedFrom(mail.queued(VerifyEmailMail)[0]?.url ?? "");

  (await client.postJson("/api/logout")).assertNoContent();
  await client.getJson("/api/csrf-cookie");
  (await client.postJson(path)).assertNoContent();

  const fresh = await ama.fresh();

  assert.equal(fresh?.email, "ama.owusu@gmail.com");
  assert.equal(fresh?.pending_email, null);
  assert.equal(fresh?.verified, true);
  (await client.postJson("/api/login", { email: "ama.owusu@gmail.com", password: "password" })).assertOk();
});

test("…the old email's link, after that, is worth nothing; so is one for an email since given up", async () => {
  const ama = await signedInAma();
  const old = postedFrom(VerifyEmailMail.for(ama).url);

  await client.patchJson("/api/user", { name: "Ama Owusu", email: "ama.owusu@gmail.com" });

  const wanted = postedFrom(mail.queued(VerifyEmailMail)[0]?.url ?? "");

  (await client.deleteJson("/api/user/email/pending")).assertOk().assertJsonPath("pending_email", null);
  (await client.postJson(wanted)).assertForbidden();
  assert.equal((await ama.fresh())?.email, "ama@example.test");

  await client.patchJson("/api/user", { name: "Ama Owusu", email: "ama.owusu@gmail.com" });
  (await client.postJson(postedFrom(mail.queued(VerifyEmailMail).at(-1)?.url ?? ""))).assertNoContent();
  (await client.postJson(old)).assertForbidden();
});

test("someone else's email, or one that isn't an email, or no name: 422 on its field; nothing changes or is mailed", async () => {
  const ama = await signedInAma();

  await UserFactory.new().create({ email: "kofi@example.test" });

  (await client.patchJson("/api/user", { name: "Ama", email: "kofi@example.test" }))
    .assertUnprocessable().assertJsonValidationErrors({ email: "Another account uses this email." });
  (await client.patchJson("/api/user", { name: "Ama", email: "nope" }))
    .assertUnprocessable().assertJsonValidationErrors({ email: "Enter an email address, like ama@example.com." });
  (await client.patchJson("/api/user", { name: "  ", email: "ama@example.test" }))
    .assertUnprocessable().assertJsonValidationErrors({ name: "Enter your name." });
  assert.equal((await ama.fresh())?.name, "Ama Owusu");
  assert.equal(mail.queued(VerifyEmailMail).length, 0);
});

test("the email someone else took while it waited: the link is a 409 and changes nothing", async () => {
  const ama = await signedInAma();

  await client.patchJson("/api/user", { name: "Ama Owusu", email: "ama.owusu@gmail.com" });
  await UserFactory.new().create({ email: "ama.owusu@gmail.com" });

  (await client.postJson(postedFrom(mail.queued(VerifyEmailMail)[0]?.url ?? ""))).assertStatus(409);
  assert.equal((await ama.fresh())?.email, "ama@example.test");
});

test("resending: the new address gets the link again; with none waiting, 409", async () => {
  await signedInAma();

  (await client.postJson("/api/user/email/resend")).assertStatus(409).assertJsonPath("message", "There's no new email waiting.");

  await client.patchJson("/api/user", { name: "Ama Owusu", email: "ama.owusu@gmail.com" });
  (await client.postJson("/api/user/email/resend")).assertNoContent();
  assert.deepEqual(mail.queuedMail.map(({ message }) => message.to[0]?.address), ["ama.owusu@gmail.com", "ama.owusu@gmail.com"]);
});

test("giving it up with none waiting is no harm", async () => {
  await signedInAma();

  (await client.deleteJson("/api/user/email/pending")).assertOk().assertJsonPath("pending_email", null);
});

test("the user is another's, never read from the request: a body's id changes no one", async () => {
  await signedInAma();

  const kofi = await UserFactory.new().create({ name: "Kofi", email: "kofi@example.test" });

  (await client.patchJson("/api/user", { id: kofi.id, name: "Ama Again", email: "ama@example.test" })).assertOk();
  assert.equal((await User.findOrFail(kofi.id)).name, "Kofi");
});
