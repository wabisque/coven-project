import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { createTestClient, useDatabase } from "@hex-js/testing";
import Invitation from "#app/Models/Invitation";
import Membership from "#app/Models/Membership";
import type User from "#app/Models/User";
import { createApp } from "#bootstrap/app";
import OrganisationFactory from "#database/factories/OrganisationFactory";
import UserFactory from "#database/factories/UserFactory";
import { invitation } from "#tests/support/invitations";

// The invitations to the signed-in user's own email, by id (S9, S12): GET /api/user/invitations, POST
// …/{invitation}/accept and …/decline — what the page for someone in no organisation uses. Each test rolled back.
const app = createApp();
const client = await createTestClient(app);
let signedInAs: number | null = null;

useDatabase(app);
beforeEach(async () => {
  signedInAs = null;
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
after(() => client.close());

// Mensah's, with Ama its owner and the bakery Esi's; Yaw has no organisation and is invited to both, and Zed is
// invited to Mensah's too.
async function world() {
  const mensah = await OrganisationFactory.new().create({ name: "Mensah & Sons Trading" });
  const bakery = await OrganisationFactory.new().create({ name: "Esi's Bakery" });
  const ama = await UserFactory.new().create({ name: "Ama", email: "ama@ledger.test", current_organisation_id: mensah.id });
  const esi = await UserFactory.new().create({ name: "Esi", email: "esi@ledger.test", current_organisation_id: bakery.id });
  const yaw = await UserFactory.new().create({ name: "Yaw", email: "yaw@example.com", current_organisation_id: null });

  await mensah.related("members").attach(ama, { role: "owner" });
  await bakery.related("members").attach(esi, { role: "owner" });

  return { mensah, bakery, ama, esi, yaw };
}

async function signIn(user: User) {
  if(signedInAs)
    (await client.postJson("/api/logout")).assertNoContent();

  signedInAs = user.id;
  (await client.postJson("/api/login", { email: user.email, password: "password" })).assertOk();
}

test("the list: theirs only, newest first, each with who, what, from whom and when — and never its token", async () => {
  const { mensah, bakery, ama, esi, yaw } = await world();
  const older = await invitation(bakery, esi, "yaw@example.com", "viewer", 3);
  const newer = await invitation(mensah, ama, "YAW@example.com", "accountant");

  await invitation(mensah, ama, "zed@example.com");
  await signIn(yaw);

  const response = await client.getJson("/api/user/invitations");

  response.assertOk();
  assert.deepEqual((response.json("") as { id: number; organisation: string; role: string; invited_by: string; expired: boolean }[]).map((one) => [one.id, one.organisation, one.role, one.invited_by, one.expired]), [
    [newer.invitation.id, "Mensah & Sons Trading", "accountant", "Ama", false],
    [older.invitation.id, "Esi's Bakery", "viewer", "Esi", false],
  ]);
  assert.match(String(response.json("0.expires_at")), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(JSON.stringify(response.json("")).includes(newer.token), false);
  assert.equal(JSON.stringify(response.json("")).includes("token"), false);
});

test("…an expired one is listed, saying so; none waiting is an empty list; not signed in: 401", async () => {
  const { mensah, ama, yaw } = await world();

  (await client.getJson("/api/user/invitations")).assertUnauthorised();
  await signIn(yaw);
  (await client.getJson("/api/user/invitations")).assertOk().assertExactJson([]);

  await invitation(mensah, ama, "yaw@example.com", "viewer", 8);
  (await client.getJson("/api/user/invitations")).assertOk().assertJsonPath("0.expired", true);
});

test("accepting by its id: they join with its role and work in it; the user as the API has them; it's used up", async () => {
  const { mensah, ama, yaw } = await world();
  const { invitation: sent } = await invitation(mensah, ama, "yaw@example.com", "accountant");

  await signIn(yaw);

  const response = await client.postJson(`/api/user/invitations/${sent.id}/accept`);

  response.assertOk().assertJsonPath("current_organisation_id", mensah.id).assertJsonPath("organisations.0.role", "accountant");
  assert.equal((await Membership.of(yaw, mensah.id))?.role, "accountant");
  assert.equal(await Invitation.where("id", sent.id).exists(), false);
  (await client.postJson(`/api/user/invitations/${sent.id}/accept`)).assertNotFound();
});

test("an expired one: 410, and nothing changes", async () => {
  const { mensah, ama, yaw } = await world();
  const { invitation: sent } = await invitation(mensah, ama, "yaw@example.com", "viewer", 8);

  await signIn(yaw);
  (await client.postJson(`/api/user/invitations/${sent.id}/accept`)).assertStatus(410);
  assert.equal(await Membership.of(yaw, mensah.id), null);
  assert.equal(await Invitation.where("id", sent.id).exists(), true);
});

test("someone else's, or one that isn't there: 404 alike, on accepting and declining; nothing of theirs is touched", async () => {
  const { mensah, ama, esi, yaw } = await world();
  const { invitation: theirs } = await invitation(mensah, ama, "zed@example.com");

  await signIn(yaw);
  (await client.postJson(`/api/user/invitations/${theirs.id}/accept`)).assertNotFound();
  (await client.postJson(`/api/user/invitations/${theirs.id}/decline`)).assertNotFound();
  (await client.postJson("/api/user/invitations/999999/accept")).assertNotFound();
  assert.equal(await Invitation.where("id", theirs.id).exists(), true);
  assert.equal(await Membership.of(yaw, mensah.id), null);

  await signIn(esi);
  (await client.postJson(`/api/user/invitations/${theirs.id}/accept`)).assertNotFound();
});

test("declining: 204, gone, no one joins; not signed in: 401", async () => {
  const { mensah, ama, yaw } = await world();
  const { invitation: sent } = await invitation(mensah, ama, "yaw@example.com");

  (await client.postJson(`/api/user/invitations/${sent.id}/decline`)).assertUnauthorised();
  await signIn(yaw);
  (await client.postJson(`/api/user/invitations/${sent.id}/decline`)).assertNoContent();
  assert.equal(await Invitation.where("id", sent.id).exists(), false);
  assert.equal(await Membership.of(yaw, mensah.id), null);
});

test("the user with none, as the API has them: no current organisation, an empty list", async () => {
  const { yaw } = await world();

  await signIn(yaw);
  (await client.getJson("/api/user")).assertOk().assertJsonPath("current_organisation_id", null).assertJsonPath("organisations", []);
});
