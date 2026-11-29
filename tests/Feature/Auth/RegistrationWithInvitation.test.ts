import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import type { MailFake } from "@hex-js/hex";
import { Mail } from "@hex-js/hex";
import { createTestClient, useDatabase } from "@hex-js/testing";
import VerifyEmailMail from "#app/Mail/VerifyEmailMail";
import Invitation from "#app/Models/Invitation";
import Membership from "#app/Models/Membership";
import Organisation from "#app/Models/Organisation";
import User from "#app/Models/User";
import { createApp } from "#bootstrap/app";
import OrganisationFactory from "#database/factories/OrganisationFactory";
import UserFactory from "#database/factories/UserFactory";
import { invitation } from "#tests/support/invitations";

// Registering with an invitation (S9, H23): POST /api/register with its token — they join that organisation alone,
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
  const mensah = await OrganisationFactory.new().create({ name: "Mensah & Sons Trading" });
  const ama = await UserFactory.new().create({ name: "Ama", email: "ama@ledger.test", current_organisation_id: mensah.id });

  await mensah.related("members").attach(ama, { role: "owner" });

  return { mensah, ama };
}

// What Ledger's register page sends with an invitation: no organisation, no currency.
const registration = (token: string, more: Record<string, unknown> = {}) => ({
  name: "Yaw Boateng",
  email: "yaw@example.com",
  password: "a long password",
  password_confirmation: "a long password",
  terms: true,
  invitation: token,
  ...more,
});

test("registering with an invitation: 201, in its organisation alone with its role, working in it, email confirmed", async () => {
  const { mensah, ama } = await world();
  const { token } = await invitation(mensah, ama, "yaw@example.com", "accountant");

  const response = await client.postJson("/api/register", registration(token));

  response.assertCreated()
    .assertJson({ name: "Yaw Boateng", email: "yaw@example.com", verified: true, current_organisation_id: mensah.id })
    .assertJsonCount(1, "organisations")
    .assertJsonPath("organisations.0.id", mensah.id)
    .assertJsonPath("organisations.0.role", "accountant");

  const user = await User.where("email", "yaw@example.com").firstOrFail();

  assert.equal(user.verified, true);
  assert.ok(user.terms_accepted_at);
  assert.equal(await Membership.where("user_id", user.id).count(), 1);
  assert.equal(await Organisation.count(), 1);
  assert.equal(await Invitation.count(), 0);
  mail.assertNotQueued(VerifyEmailMail);

  (await client.getJson("/api/user")).assertOk().assertJsonPath("email", "yaw@example.com");
});

test("…the invitation's email, whatever the case they type; another's, an expired one or a made-up one: asked again; once used, it's an account that exists", async () => {
  const { mensah, ama } = await world();
  const { token } = await invitation(mensah, ama, "yaw@example.com");
  const { token: old } = await invitation(mensah, ama, "old@example.com", "viewer", 8);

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
  const { mensah, ama } = await world();
  const { token } = await invitation(mensah, ama, "yaw@example.com");

  await UserFactory.new().create({ email: "yaw@example.com" });

  (await client.postJson("/api/register", registration(token)))
    .assertUnprocessable().assertJsonPath("errors.email.0", "An account with this email already exists.");
  assert.equal(await Invitation.count(), 1);
});

test("without an invitation, the organisation and its currency are still asked for", async () => {
  await client.postJson("/api/register", { ...registration(""), invitation: null })
    .then((response) => response.assertUnprocessable().assertJsonValidationErrors(["organisation", "currency"]));
});
