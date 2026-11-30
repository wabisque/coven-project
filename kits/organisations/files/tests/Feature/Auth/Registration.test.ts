import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import type { MailFake } from "@coven-js/coven";
import { Mail } from "@coven-js/coven";
import { createTestClient, useDatabase } from "@coven-js/testing";
import VerifyEmailMail from "#app/Mail/VerifyEmailMail";
import Membership from "#app/Models/Membership";
import Organisation from "#app/Models/Organisation";
import User from "#app/Models/User";
import { createApp } from "#bootstrap/app";
import UserFactory from "#database/factories/UserFactory";

// Registering: POST /api/register makes the account and its organisation, which they own and work in, signs them in and queues the link that confirms their email. Mail is faked; each test is
// rolled back.
const app = createApp();
const client = await createTestClient(app);
let mail: MailFake;

useDatabase(app);
beforeEach(async () => {
  mail = Mail.fake();
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
after(() => client.close());

const ama = { name: "Ama", email: "ama@example.test", organisation: "Acme", password: "a long password", password_confirmation: "a long password" };

test("registering: 201, the user as the API has them, unconfirmed, signed in, owning the organisation they started and working in it", async () => {
  const made = (await client.postJson("/api/register", ama)).assertCreated();
  const user = await User.where("email", "ama@example.test").firstOrFail();
  const organisation = await Organisation.where("name", "Acme").firstOrFail();

  made.assertJsonPath("name", "Ama").assertJsonPath("verified", false).assertJsonPath("current_organisation_id", organisation.id);
  assert.deepEqual((made.json("organisations") as { name: string; role: string }[]).map((one) => [one.name, one.role]), [["Acme", "owner"]]);
  assert.equal((await Membership.of(user, organisation.id))?.role, "owner");
  assert.equal(JSON.stringify(made.json()).includes("a long password"), false);
  (await client.getJson("/api/user")).assertOk().assertJsonPath("email", "ama@example.test");
});

test("a link to confirm the email is queued to them, not sent in the request", async () => {
  await client.postJson("/api/register", ama);

  mail.assertQueuedTimes(VerifyEmailMail, 1);
  mail.assertQueued(VerifyEmailMail, (sent, message) => message.to[0]?.address == "ama@example.test" && sent.name == "Ama");
  mail.assertNothingSent();
});

test("an email that has an account, a short password or one not confirmed, a missing name or organisation: 422, saying which, and nothing's made", async () => {
  await UserFactory.new().create({ email: "ama@example.test" });

  (await client.postJson("/api/register", ama)).assertJsonValidationErrors(["email"]);
  (await client.postJson("/api/register", { ...ama, email: "kofi@example.test", password: "short", password_confirmation: "short" })).assertJsonValidationErrors(["password"]);
  (await client.postJson("/api/register", { ...ama, email: "kofi@example.test", password_confirmation: "another" })).assertJsonValidationErrors(["password"]);
  (await client.postJson("/api/register", { ...ama, email: "kofi@example.test", name: "" })).assertJsonValidationErrors(["name"]);
  (await client.postJson("/api/register", { ...ama, email: "kofi@example.test", organisation: undefined })).assertJsonValidationErrors(["organisation"]);
  assert.equal(await Organisation.where("name", "Acme").exists(), false);
  mail.assertNothingQueued();
});

test("someone signed in can't register: 409", async () => {
  await client.postJson("/api/register", ama);
  (await client.postJson("/api/register", { ...ama, email: "kofi@example.test" })).assertStatus(409);
});
