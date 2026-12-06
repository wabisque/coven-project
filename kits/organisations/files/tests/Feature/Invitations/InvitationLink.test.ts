import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { createTestClient, useDatabase } from "@coven-js/testing";
import Invitation from "#app/Models/Invitation";
import Membership from "#app/Models/Membership";
import User from "#app/Models/User";
import { createApp } from "#bootstrap/app";
import OrganisationFactory from "#database/factories/OrganisationFactory";
import UserFactory from "#database/factories/UserFactory";
import { invitation } from "#tests/support/invitations";

// An invitation by its link's token: GET /api/invitations/{token} for anyone, POST …/accept and …/decline
// for the user it's for. Each test rolled back.
const app = createApp();
const client = await createTestClient(app);

useDatabase(app);
beforeEach(async () => {
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
after(() => client.close());

// Owusu's, with Ama its owner; Yaw, who has an account of their own and is invited to it; the bakery Yaw owns.
async function world() {
  const owusu = await OrganisationFactory.new().create({ name: "Owusu & Sons Trading" });
  const bakery = await OrganisationFactory.new().create({ name: "Yaw's Bakery" });
  const ama = await UserFactory.new().create({ name: "Ama", email: "ama@example.test", current_organisation_id: owusu.id });
  const yaw = await UserFactory.new().create({ name: "Yaw", email: "yaw@example.com", current_organisation_id: bakery.id });

  await owusu.related("members").attach(ama, { role: "owner" });
  await bakery.related("members").attach(yaw, { role: "owner" });

  return { owusu, bakery, ama, yaw };
}

async function signIn(user: User) {
  (await client.postJson("/api/login", { email: user.email, password: "password" })).assertOk();
}

test("anyone with the link sees whose it is, where to, as what, and from whom: without signing in", async () => {
  const { owusu, ama } = await world();
  const { token } = await invitation(owusu, ama, "yaw@example.com", "member");

  (await client.getJson(`/api/invitations/${token}`)).assertOk().assertExactJson({
    email: "yaw@example.com",
    role: "member",
    organisation: "Owusu & Sons Trading",
    invited_by: "Ama",
    expired: false,
  });
});

test("…expired, the page still says whose it was; a revoked one, a made-up one, a wrong-looking one: not found", async () => {
  const { owusu, ama } = await world();
  const { token } = await invitation(owusu, ama, "yaw@example.com", "member", 8);
  const { invitation: revoked, token: gone } = await invitation(owusu, ama, "zed@example.com");

  (await client.getJson(`/api/invitations/${token}`)).assertOk().assertJsonPath("expired", true).assertJsonPath("invited_by", "Ama");

  await revoked.delete();
  (await client.getJson(`/api/invitations/${gone}`)).assertNotFound()
    .assertJsonPath("message", "This invitation isn't valid: it may have been revoked or used.");
  (await client.getJson(`/api/invitations/${"0".repeat(64)}`)).assertNotFound();
  (await client.getJson("/api/invitations/invite-1")).assertNotFound();
});

test("accepting: they join with its role, work in it, and the invitation is used up", async () => {
  const { owusu, bakery, ama, yaw } = await world();
  const { token } = await invitation(owusu, ama, "Yaw@Example.com", "member");

  await signIn(yaw);

  const response = await client.postJson(`/api/invitations/${token}/accept`);

  response.assertOk().assertJsonPath("current_organisation_id", owusu.id);
  assert.deepEqual(
    (response.json("organisations") as { id: number; role: string }[]).map((organisation) => [organisation.id, organisation.role]).sort(),
    [[bakery.id, "owner"], [owusu.id, "member"]].sort(),
  );
  assert.equal((await Membership.of(yaw, owusu.id))?.role, "member");
  assert.equal((await User.findOrFail(yaw.id)).current_organisation_id, owusu.id);
  assert.equal(await Invitation.count(), 0);

  (await client.postJson(`/api/invitations/${token}/accept`)).assertNotFound();
});

test("accepting when already in it: no second place, the role they had", async () => {
  const { owusu, ama, yaw } = await world();

  await owusu.related("members").attach(yaw, { role: "admin" });

  const { token } = await invitation(owusu, ama, "yaw@example.com", "member");

  await signIn(yaw);
  (await client.postJson(`/api/invitations/${token}/accept`)).assertOk();

  assert.equal(await Membership.where("organisation_id", owusu.id).where("user_id", yaw.id).count(), 1);
  assert.equal((await Membership.of(yaw, owusu.id))?.role, "admin");
});

test("accepting: only the user it's for, not once it has expired, and signed in", async () => {
  const { owusu, ama, yaw } = await world();
  const { token } = await invitation(owusu, ama, "zed@example.com");
  const { token: old } = await invitation(owusu, ama, "yaw@example.com", "member", 8);

  (await client.postJson(`/api/invitations/${token}/accept`)).assertUnauthorised();

  await signIn(yaw);
  (await client.postJson(`/api/invitations/${token}/accept`)).assertForbidden().assertJsonPath("message", "This invitation is for zed@example.com.");
  (await client.postJson(`/api/invitations/${old}/accept`)).assertStatus(410).assertJsonPath("message", "This invitation has expired.");
  (await client.postJson(`/api/invitations/${"f".repeat(64)}/accept`)).assertNotFound();

  assert.equal(await Membership.of(yaw, owusu.id), null);
  assert.equal(await Invitation.count(), 2);
});

test("declining: 204, it's gone and they haven't joined; not another's", async () => {
  const { owusu, ama, yaw } = await world();
  const { token } = await invitation(owusu, ama, "yaw@example.com");
  const { token: other } = await invitation(owusu, ama, "zed@example.com");

  (await client.postJson(`/api/invitations/${token}/decline`)).assertUnauthorised();

  await signIn(yaw);
  (await client.postJson(`/api/invitations/${other}/decline`)).assertForbidden().assertJsonPath("message", "This invitation is for zed@example.com.");
  (await client.postJson(`/api/invitations/${token}/decline`)).assertNoContent();

  assert.equal(await Membership.of(yaw, owusu.id), null);
  assert.equal(await Invitation.count(), 1);
  (await client.getJson(`/api/invitations/${token}`)).assertNotFound();
});
