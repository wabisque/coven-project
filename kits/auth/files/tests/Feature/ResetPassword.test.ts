import { after, beforeEach, test } from "node:test";
import type { MailFake } from "@coven-js/coven";
import { Mail } from "@coven-js/coven";
import { createTestClient, useDatabase } from "@coven-js/testing";
import ResetPasswordMail from "#app/Mail/ResetPasswordMail";
import { createApp } from "#bootstrap/app";
import UserFactory from "#database/factories/UserFactory";

// Setting a new password from a reset link: POST /api/reset-password with what the link carried. Each
// test rolled back.
const app = createApp();
const client = await createTestClient(app);
let mail: MailFake;

useDatabase(app);
beforeEach(async () => {
  mail = Mail.fake();
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
after(() => client.close());

const chosen = { password: "a new password", password_confirmation: "a new password" };

// Asks for Ama's link, and gives back its token.
async function linkToken() {
  await UserFactory.new().create({ email: "ama@example.test" });
  await client.postJson("/api/forgot-password", { email: "ama@example.test" });

  return new URL(mail.queued(ResetPasswordMail)[0]?.url ?? "").searchParams.get("token") ?? "";
}

test("the link's token and email, and a new password: 204; the new one signs in, the old one doesn't", async () => {
  const token = await linkToken();

  (await client.postJson("/api/reset-password", { token, email: "ama@example.test", ...chosen }))
    .assertNoContent();
  (await client.postJson("/api/login", { email: "ama@example.test", password: "password" })).assertUnprocessable();
  (await client.postJson("/api/login", { email: "ama@example.test", password: "a new password" })).assertOk();
});

test("…once only", async () => {
  const token = await linkToken();
  const reset = { token, email: "ama@example.test", ...chosen };

  (await client.postJson("/api/reset-password", reset)).assertNoContent();
  (await client.postJson("/api/reset-password", reset))
    .assertUnprocessable()
    .assertJsonValidationErrors({ email: "This password reset token is invalid." });
});

test("a session signed in before the reset: signed out", async () => {
  const token = await linkToken();
  const elsewhere = await createTestClient(app);

  try {
    await elsewhere.getJson("/api/csrf-cookie");
    (await elsewhere.postJson("/api/login", { email: "ama@example.test", password: "password" })).assertOk();

    await client.postJson("/api/reset-password", { token, email: "ama@example.test", ...chosen });

    (await elsewhere.getJson("/api/user")).assertUnauthorised();
  } finally {
    await elsewhere.close();
  }
});

test("a token that isn't theirs, or a password unconfirmed: 422", async () => {
  await linkToken();

  (await client.postJson("/api/reset-password", { token: "0".repeat(64), email: "ama@example.test", ...chosen }))
    .assertUnprocessable()
    .assertJsonValidationErrors({ email: "This password reset token is invalid." });
  (await client.postJson("/api/reset-password", { token: "x", email: "ama@example.test", password: "a new password", password_confirmation: "other" }))
    .assertUnprocessable()
    .assertJsonValidationErrors(["password"]);
});
