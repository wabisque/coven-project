import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import type { MailFake } from "@coven-js/coven";
import { Mail } from "@coven-js/coven";
import { createTestClient, useDatabase } from "@coven-js/testing";
import VerifyEmailMail from "#app/Mail/VerifyEmailMail";
import User from "#app/Models/User";
import { createApp } from "#bootstrap/app";
import UserFactory from "#database/factories/UserFactory";

// Registering: POST /api/register makes the account, signs them in and queues the link that confirms their email. Mail is faked; each test is rolled back.
const app = createApp();
const client = await createTestClient(app);
let mail: MailFake;

useDatabase(app);
beforeEach(async () => {
  mail = Mail.fake();
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
after(() => client.close());

const ama = { name: "Ama", email: "ama@example.test", password: "a long password", password_confirmation: "a long password" };

test("registering: 201, the user as the API has them, unconfirmed, signed in; the password is kept hashed", async () => {
  const made = (await client.postJson("/api/register", ama)).assertCreated();

  made.assertJsonPath("name", "Ama").assertJsonPath("email", "ama@example.test").assertJsonPath("verified", false);
  assert.equal(JSON.stringify(made.json()).includes("a long password"), false);
  (await client.getJson("/api/user")).assertOk().assertJsonPath("email", "ama@example.test");
  assert.notEqual((await User.where("email", "ama@example.test").firstOrFail()).password, "a long password");
});

test("a link to confirm the email is queued to them, not sent in the request", async () => {
  await client.postJson("/api/register", ama);

  mail.assertQueuedTimes(VerifyEmailMail, 1);
  mail.assertQueued(VerifyEmailMail, (sent, message) => message.to[0]?.address == "ama@example.test" && sent.name == "Ama");
  mail.assertNothingSent();
});

test("an email that has an account, a short password or one not confirmed, or a missing name: 422, saying which", async () => {
  await UserFactory.new().create({ email: "ama@example.test" });

  (await client.postJson("/api/register", ama)).assertJsonValidationErrors(["email"]);
  (await client.postJson("/api/register", { ...ama, email: "kofi@example.test", password: "short", password_confirmation: "short" })).assertJsonValidationErrors(["password"]);
  (await client.postJson("/api/register", { ...ama, email: "kofi@example.test", password_confirmation: "another" })).assertJsonValidationErrors(["password"]);
  (await client.postJson("/api/register", { ...ama, email: "kofi@example.test", name: "" })).assertJsonValidationErrors(["name"]);
  mail.assertNothingQueued();
});

test("someone signed in can't register: 409", async () => {
  await client.postJson("/api/register", ama);
  (await client.postJson("/api/register", { ...ama, email: "kofi@example.test" })).assertStatus(409);
});
