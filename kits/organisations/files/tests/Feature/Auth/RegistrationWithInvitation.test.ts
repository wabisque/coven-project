import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import type { MailFake } from "@coven-js/coven";
import { Mail } from "@coven-js/coven";
import { createTestClient, useDatabase } from "@coven-js/testing";
import VerifyEmailMail from "#app/Mail/VerifyEmailMail";
import Invitation from "#app/Models/Invitation";
import Membership from "#app/Models/Membership";
import Organisation from "#app/Models/Organisation";
import User from "#app/Models/User";
import { createApp } from "#bootstrap/app";
import OrganisationFactory from "#database/factories/OrganisationFactory";
import UserFactory from "#database/factories/UserFactory";
import { invitation } from "#tests/support/invitations";

// Registering with an invitation: POST /api/register with its token — they join that organisation alone,
// in its role, working in it, their email confirmed, with no organisation of their own. Each test rolled back.
const app = createApp();
const client = await createTestClient(app);
let mail: MailFake;

useDatabase(app);
beforeEach(async () => {
  mail = Mail.fake();
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
after(() => client.close());

async function world() {
  const owusu = await OrganisationFactory.new().create({ name: "Owusu & Sons Trading" });
  const ama = await UserFactory.new().create({ name: "Ama", email: "ama@example.test", current_organisation_id: owusu.id });

  await owusu.related("members").attach(ama, { role: "owner" });

  return { owusu, ama };
}

// What the app's register page sends with an invitation: no organisation.
const registration = (token: string, more: Record<string, unknown> = {}) => ({
  name: "Yaw Boateng",
  email: "yaw@example.com",
  password: "a long password",
  password_confirmation: "a long password",
  invitation: token,
  ...more,
});

test("registering with an invitation: 201, in its organisation alone with its role, working in it, email confirmed", async () => {
  const { owusu, ama } = await world();
  const { token } = await invitation(owusu, ama, "yaw@example.com", "member");

  const response = await client.postJson("/api/register", registration(token));

  response.assertCreated()
    .assertJson({ name: "Yaw Boateng", email: "yaw@example.com", verified: true, current_organisation_id: owusu.id })
    .assertJsonCount(1, "organisations")
    .assertJsonPath("organisations.0.id", owusu.id)
    .assertJsonPath("organisations.0.role", "member");

  const user = await User.where("email", "yaw@example.com").firstOrFail();

  assert.equal(user.verified, true);
  assert.equal(await Membership.where("user_id", user.id).count(), 1);
  assert.equal(await Organisation.count(), 1);
  assert.equal(await Invitation.count(), 0);
  mail.assertNotQueued(VerifyEmailMail);

  (await client.getJson("/api/user")).assertOk().assertJsonPath("email", "yaw@example.com");
});

test("…the invitation's email, whatever the case they type; another's, an expired one or a made-up one: asked again; once used, it's an account that exists", async () => {
  const { owusu, ama } = await world();
  const { token } = await invitation(owusu, ama, "yaw@example.com");
  const { token: old } = await invitation(owusu, ama, "old@example.com", "member", 8);

  (await client.postJson("/api/register", registration(token, { email: "zed@example.com" })))
    .assertUnprocessable().assertJsonPath("errors.email.0", "This invitation is for yaw@example.com.");
  (await client.postJson("/api/register", registration(old, { email: "old@example.com" })))
    .assertUnprocessable().assertJsonPath("errors.invitation.0", "This invitation has expired.");
  (await client.postJson("/api/register", registration("0".repeat(64))))
    .assertUnprocessable().assertJsonPath("errors.invitation.0", "This invitation isn't valid: it may have been revoked or used.");
  assert.equal(await User.where("email", "yaw@example.com").exists(), false);

  (await client.postJson("/api/register", registration(token, { email: "YAW@Example.com" }))).assertCreated();
  assert.equal(await Organisation.count(), 1);

  await client.postJson("/api/logout");
  (await client.postJson("/api/register", registration(token)))
    .assertUnprocessable().assertJsonPath("errors.email.0", "An account with this email already exists.");
});

test("an email that has an account already: 422 as it is without one — they sign in and accept", async () => {
  const { owusu, ama } = await world();
  const { token } = await invitation(owusu, ama, "yaw@example.com");

  await UserFactory.new().create({ email: "yaw@example.com" });

  (await client.postJson("/api/register", registration(token)))
    .assertUnprocessable().assertJsonPath("errors.email.0", "An account with this email already exists.");
  assert.equal(await Invitation.count(), 1);
});

test("without an invitation, the organisation is still asked for", async () => {
  await client.postJson("/api/register", { ...registration(""), invitation: null })
    .then((response) => response.assertUnprocessable().assertJsonValidationErrors(["organisation"]));
});
