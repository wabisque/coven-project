import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { ArrayBroadcaster, BroadcastManager } from "@coven-js/coven";
import { createTestClient, useDatabase } from "@coven-js/testing";
import type User from "#app/Models/User";
import { createApp } from "#bootstrap/app";
import OrganisationFactory from "#database/factories/OrganisationFactory";
import UserFactory from "#database/factories/UserFactory";
import { invitation } from "#tests/support/invitations";

// What a notification does when Realtime is on: it's pushed to the page of whoever it's for — their private channel, as the event `notification`, with its id and what it says — as well as being kept
// for the page that asks. Each test is rolled back; broadcasts are kept in memory (`BROADCAST_CONNECTION=array`), and the queue runs jobs as they're pushed (`sync`).
const app = createApp();
const client = await createTestClient(app);
let signedInAs: number | null = null;

useDatabase(app);
beforeEach(async () => {
  signedInAs = null;
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
after(() => client.close());

async function world() {
  const acme = await OrganisationFactory.new().create({ name: "Acme" });
  const ama = await UserFactory.new().create({ name: "Ama Owusu", email: "ama@example.test", current_organisation_id: acme.id });
  const kofi = await UserFactory.new().create({ name: "Kofi Boateng", email: "kofi@example.test", current_organisation_id: acme.id });
  const yaw = await UserFactory.new().create({ name: "Yaw Asante", email: "yaw@example.com", current_organisation_id: null });

  await acme.related("members").attach(ama, { role: "owner" });
  await acme.related("members").attach(kofi, { role: "member" });

  return { acme, ama, kofi, yaw };
}

async function signIn(user: User) {
  if(signedInAs)
    (await client.postJson("/api/logout")).assertNoContent();

  signedInAs = user.id;
  (await client.postJson("/api/login", { email: user.email, password: "password" })).assertOk();
}

const pushed = () => {
  const connection = app.make(BroadcastManager).connection();

  assert.ok(connection instanceof ArrayBroadcaster);

  return connection.broadcasts.filter((one) => one.event == "notification");
};

test("a notification is pushed to the page of whoever it's for: their private channel, as the event notification, with its id and what it says", async () => {
  const { acme, ama, yaw } = await world();
  const { invitation: invited } = await invitation(acme, ama, "yaw@example.com", "member");
  const before = pushed().length;

  await signIn(yaw);
  (await client.postJson(`/api/user/invitations/${invited.id}/accept`)).assertOk();

  const [one] = pushed().slice(before);
  const data = one?.data as { id: string; type: string; message: string };

  assert.equal(pushed().length - before, 1);
  assert.deepEqual(one?.channels, [`private-user.${ama.id}`]);
  assert.equal(data.type, "InviteeJoined");
  assert.equal(data.message, "Yaw Asante accepted your invitation and joined Acme as a member.");

  await signIn(ama);

  const listed = (await client.getJson("/api/user/notifications")).assertOk().json("notifications") as { id: string }[];

  assert.equal(listed[0]?.id, data.id, "the page can tell the pushed one from the one it lists");
});

test("…a member removed is pushed theirs", async () => {
  const { acme, ama, kofi } = await world();
  const before = pushed().length;

  await signIn(ama);
  (await client.deleteJson(`/api/organisations/${acme.id}/members/${kofi.id}`)).assertNoContent();

  assert.deepEqual(pushed().slice(before).map((one) => one.channels), [[`private-user.${kofi.id}`]]);
});
