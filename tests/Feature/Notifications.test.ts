import assert from "node:assert/strict";
import { after, afterEach, beforeEach, test } from "node:test";
import type { EventFake, MailFake } from "@hex-js/hex";
import { ArrayBroadcaster, BroadcastManager, Event, Mail, MailMessage, Notifications } from "@hex-js/hex";
import { createTestClient, useDatabase } from "@hex-js/testing";
import InvitationAccepted from "#app/Events/InvitationAccepted";
import MemberRemoved from "#app/Events/MemberRemoved";
import InviteeJoined from "#app/Notifications/InviteeJoined";
import RemovedFromOrganisation from "#app/Notifications/RemovedFromOrganisation";
import type User from "#app/Models/User";
import { createApp } from "#bootstrap/app";
import OrganisationFactory from "#database/factories/OrganisationFactory";
import UserFactory from "#database/factories/UserFactory";
import { invitation } from "#tests/support/invitations";

// What the app tells its users (H31, H32): events dispatched when an invitation is accepted — through its link, from the page for someone
// in none, by registering with it — and when a member's removed (not when they leave), the queued listeners that notify the inviter and the
// removed member (by mail and in-app), and the signed-in user's notifications API: the page with its unread count, one or all marked read,
// one deleted, each only the user's own. Each test rolled back; the queue runs jobs as they're pushed (`sync`), so a listener has done its
// work by the time a request has answered.
const app = createApp();
const client = await createTestClient(app);
let mail: MailFake;
let signedInAs: number | null = null;
let fakeEvents: EventFake | null = null;

useDatabase(app);
beforeEach(async () => {
  signedInAs = null;
  mail = Mail.fake();
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
afterEach(() => {
  fakeEvents?.restore();
  fakeEvents = null;
});
after(() => client.close());

async function world() {
  const mensah = await OrganisationFactory.new().create({ name: "Mensah & Sons Trading" });
  const ama = await UserFactory.new().create({ name: "Ama Mensah", email: "ama@ledger.test", current_organisation_id: mensah.id });
  const kofi = await UserFactory.new().create({ name: "Kofi Boateng", email: "kofi@ledger.test", current_organisation_id: mensah.id });
  const yaw = await UserFactory.new().create({ name: "Yaw Asante", email: "yaw@example.com", current_organisation_id: null });

  await mensah.related("members").attach(ama, { role: "owner" });
  await mensah.related("members").attach(kofi, { role: "accountant" });

  return { mensah, ama, kofi, yaw };
}

async function signIn(user: User) {
  if(signedInAs)
    (await client.postJson("/api/logout")).assertNoContent();

  signedInAs = user.id;
  (await client.postJson("/api/login", { email: user.email, password: "password" })).assertOk();
}

type Listed = { notifications: { id: string; type: string; data: { message: string }; read_at: string | null; created_at: string }[]; total: number; unread: number; page: number; page_size: number };

const inbox = async (query = "") => (await client.getJson(`/api/user/notifications${query}`)).assertOk().json("") as Listed;

// ---------- The events ----------

test("accepting an invitation from the page for someone in none dispatches InvitationAccepted, with its ids and its role", async () => {
  const { mensah, ama, yaw } = await world();
  const { invitation: invited } = await invitation(mensah, ama, "yaw@example.com", "accountant");
  const fake: EventFake = fakeEvents = Event.fake();

  await signIn(yaw);
  (await client.postJson(`/api/user/invitations/${invited.id}/accept`)).assertOk();

  fake.assertDispatchedTimes(InvitationAccepted, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(fake.dispatched(InvitationAccepted)[0])), { organisation: mensah.id, inviter: ama.id, user: yaw.id, role: "accountant" });
});

test("…through its link; and by registering with it", async () => {
  const { mensah, ama, yaw } = await world();
  const link = await invitation(mensah, ama, "yaw@example.com", "viewer");
  const fake = fakeEvents = Event.fake();

  await signIn(yaw);
  (await client.postJson(`/api/invitations/${link.token}/accept`)).assertOk();
  fake.assertDispatched(InvitationAccepted, (event) => event.user == yaw.id && event.role == "viewer" && event.inviter == ama.id);

  const joining = await invitation(mensah, ama, "new@example.com", "admin");

  (await client.postJson("/api/logout")).assertNoContent();
  await client.withoutCookies().getJson("/api/csrf-cookie");
  (await client.postJson("/api/register", { name: "New Person", email: "new@example.com", password: "a long password", password_confirmation: "a long password", terms: true, invitation: joining.token })).assertCreated();

  fake.assertDispatchedTimes(InvitationAccepted, 2);
  fake.assertDispatched(InvitationAccepted, (event) => event.role == "admin" && event.organisation == mensah.id && event.inviter == ama.id);
});

test("removing a member dispatches MemberRemoved, with who did it; leaving, which is no one's doing, doesn't", async () => {
  const { mensah, ama, kofi } = await world();
  const fake = fakeEvents = Event.fake();

  const bakery = await OrganisationFactory.new().create({ name: "Kofi's Bakery" });

  await bakery.related("members").attach(kofi, { role: "owner" });
  await signIn(kofi);
  (await client.deleteJson(`/api/organisations/${mensah.id}/membership`)).assertOk();
  fake.assertNothingDispatched();

  await mensah.related("members").attach(kofi, { role: "accountant" });
  await signIn(ama);
  (await client.deleteJson(`/api/organisations/${mensah.id}/members/${kofi.id}`)).assertNoContent();

  fake.assertDispatchedTimes(MemberRemoved, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(fake.dispatched(MemberRemoved)[0])), { organisation: mensah.id, user: kofi.id, by: ama.id });
});

// ---------- The listeners ----------

test("an accepted invitation tells whoever sent it, in Ledger and by mail, in the words of when it happened", async () => {
  const { mensah, ama, yaw } = await world();
  const { invitation: invited } = await invitation(mensah, ama, "yaw@example.com", "accountant");

  await signIn(yaw);
  (await client.postJson(`/api/user/invitations/${invited.id}/accept`)).assertOk();
  await signIn(ama);

  const { notifications, unread } = await inbox();

  assert.equal(unread, 1);
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0]?.type, "InviteeJoined");
  assert.equal(notifications[0]?.data.message, "Yaw Asante accepted your invitation and joined Mensah & Sons Trading as an accountant.");
  assert.equal(notifications[0]?.read_at, null);

  const [queued] = mail.queuedMail;

  assert.equal(mail.queuedMail.length, 1);
  assert.equal(queued?.message.to[0]?.address, "ama@ledger.test");
  assert.equal(queued?.message.subject, "Yaw Asante joined Mensah & Sons Trading");
  mail.assertQueued(MailMessage, (_, message) => message.text.includes("/settings/members"));
});

test("…one whose sender has since left is told to no one", async () => {
  const { mensah, ama, yaw } = await world();
  const { invitation: invited } = await invitation(mensah, ama, "yaw@example.com");

  await invited.update({ invited_by: null });
  await signIn(yaw);
  (await client.postJson(`/api/user/invitations/${invited.id}/accept`)).assertOk();
  assert.equal(mail.queuedMail.length, 0);
  await signIn(ama);
  assert.equal((await inbox()).total, 0);
});

test("a member removed is told so, in Ledger and by mail, wherever they work", async () => {
  const { mensah, ama, kofi } = await world();

  await signIn(ama);
  (await client.deleteJson(`/api/organisations/${mensah.id}/members/${kofi.id}`)).assertNoContent();
  await signIn(kofi);

  const { notifications } = await inbox();

  assert.equal(notifications[0]?.type, "RemovedFromOrganisation");
  assert.equal(notifications[0]?.data.message, "Ama Mensah removed you from Mensah & Sons Trading.");
  assert.equal(mail.queuedMail[0]?.message.to[0]?.address, "kofi@ledger.test");
  assert.equal(mail.queuedMail[0]?.message.subject, "You were removed from Mensah & Sons Trading");
});

// ---------- The API ----------

test("the notifications need someone signed in", async () => {
  (await client.getJson("/api/user/notifications")).assertUnauthorised();
  (await client.postJson("/api/user/notifications/read")).assertUnauthorised();
});

test("the list: the user's own, newest first, what each says, and how many are unread; paged; the unread alone", async () => {
  const { ama, kofi } = await world();

  await Notifications.send(ama, new InviteeJoined("Yaw", "Mensah & Sons Trading", "viewer"));
  await new Promise((resolve) => setTimeout(resolve, 5));
  await Notifications.send(ama, new RemovedFromOrganisation("Kofi", "Mensah & Sons Trading"));
  await Notifications.send(kofi, new InviteeJoined("Zed", "Elsewhere", "admin"));
  await signIn(ama);

  const all = await inbox();

  assert.equal(all.total, 2);
  assert.equal(all.unread, 2);
  assert.deepEqual(all.notifications.map((one) => one.type), ["RemovedFromOrganisation", "InviteeJoined"]);
  assert.deepEqual([all.page, all.page_size], [1, 25]);
  assert.match(all.notifications[0]?.created_at ?? "", /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);

  const second = await inbox("?per_page=1&page=2");

  assert.deepEqual([second.notifications.length, second.notifications[0]?.type, second.total, second.unread, second.page_size], [1, "InviteeJoined", 2, 2, 1]);
  assert.equal((await inbox("?per_page=1")).unread, 2);

  (await client.postJson(`/api/user/notifications/${all.notifications[0]?.id}/read`)).assertNoContent();
  assert.deepEqual((await inbox("?unread=1")).notifications.map((one) => one.type), ["InviteeJoined"]);
  assert.equal((await inbox("?per_page=500")).page_size, 50);
});

test("marking one read: 204, twice no error; another's, or none, is a 404; all of them read", async () => {
  const { ama, kofi } = await world();

  await Notifications.send(ama, new InviteeJoined("Yaw", "Mensah", "viewer"));
  await Notifications.send(ama, new InviteeJoined("Esi", "Mensah", "viewer"));
  await Notifications.send(kofi, new InviteeJoined("Zed", "Elsewhere", "admin"));
  await signIn(kofi);

  const theirs = (await inbox()).notifications[0]?.id;

  await signIn(ama);

  const mine = (await inbox()).notifications;

  (await client.postJson(`/api/user/notifications/${mine[0]?.id}/read`)).assertNoContent();
  (await client.postJson(`/api/user/notifications/${mine[0]?.id}/read`)).assertNoContent();
  (await client.postJson(`/api/user/notifications/${theirs}/read`)).assertNotFound();
  (await client.postJson("/api/user/notifications/5d3c2d9e-1f5b-4f8e-9a53-2f2f0d0b7a11/read")).assertNotFound();
  (await client.postJson("/api/user/notifications/not-an-id/read")).assertNotFound();
  assert.equal((await inbox()).unread, 1);

  (await client.postJson("/api/user/notifications/read")).assertNoContent();
  assert.equal((await inbox()).unread, 0);
  await signIn(kofi);
  assert.equal((await inbox()).unread, 1);
});

test("deleting one: theirs, 204; another's or none, a 404", async () => {
  const { ama, kofi } = await world();

  await Notifications.send(ama, new InviteeJoined("Yaw", "Mensah", "viewer"));
  await Notifications.send(kofi, new InviteeJoined("Zed", "Elsewhere", "admin"));
  await signIn(kofi);

  const theirs = (await inbox()).notifications[0]?.id;

  await signIn(ama);

  const mine = (await inbox()).notifications[0]?.id;

  (await client.deleteJson(`/api/user/notifications/${theirs}`)).assertNotFound();
  (await client.deleteJson(`/api/user/notifications/${mine}`)).assertNoContent();
  (await client.deleteJson(`/api/user/notifications/${mine}`)).assertNotFound();
  assert.equal((await inbox()).total, 0);
});

// ---------- Broadcasting ----------

const pushed = () => {
  const connection = app.make(BroadcastManager).connection();

  assert.ok(connection instanceof ArrayBroadcaster);

  return connection.broadcasts.filter((one) => one.event == "notification");
};
const sign = (channel: string, socket = "123.456") => client.postJson("/api/broadcasting/auth", { socket_id: socket, channel_name: channel });

test("a notification is pushed to the page of whoever it's for: their private channel, as the event notification, with its id and what it says", async () => {
  const { mensah, ama, yaw } = await world();
  const { invitation: invited } = await invitation(mensah, ama, "yaw@example.com", "accountant");
  const before = pushed().length;

  await signIn(yaw);
  (await client.postJson(`/api/user/invitations/${invited.id}/accept`)).assertOk();

  const [one] = pushed().slice(before);
  const data = one?.data as { id: string; type: string; message: string };

  assert.equal(pushed().length - before, 1);
  assert.deepEqual(one?.channels, [`private-user.${ama.id}`]);
  assert.equal(data.type, "InviteeJoined");
  assert.equal(data.message, "Yaw Asante accepted your invitation and joined Mensah & Sons Trading as an accountant.");

  await signIn(ama);
  assert.equal((await inbox()).notifications[0]?.id, data.id, "the page can tell the pushed one from the one it lists");
});

test("…a member removed is pushed theirs", async () => {
  const { mensah, ama, kofi } = await world();
  const before = pushed().length;

  await signIn(ama);
  (await client.deleteJson(`/api/organisations/${mensah.id}/members/${kofi.id}`)).assertNoContent();

  assert.deepEqual(pushed().slice(before).map((one) => one.channels), [[`private-user.${kofi.id}`]]);
});

test("a page asks to listen to its own private channel and is signed: an answer the WebSocket server can check", async () => {
  const { ama } = await world();

  (await sign(`private-user.${ama.id}`)).assertUnauthorised();
  await signIn(ama);

  const answer = (await sign(`private-user.${ama.id}`, "123.456")).assertOk().json("auth") as string;

  assert.match(answer, /^[^:]+:[0-9a-f]{64}$/);
  assert.equal(answer, app.make(BroadcastManager).signature("123.456", `private-user.${ama.id}`).toString());
});

test("…not another user's channel (403), not a channel that's no one's, not a public one; and what's malformed is a 422", async () => {
  const { ama, kofi } = await world();

  await signIn(ama);
  (await sign(`private-user.${kofi.id}`)).assertForbidden();
  (await sign("private-organisation.1")).assertForbidden();
  (await sign("user.1")).assertForbidden();
  (await client.postJson("/api/broadcasting/auth", { socket_id: "nope", channel_name: `private-user.${ama.id}` })).assertStatus(422);
});
