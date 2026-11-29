import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import type { MailFake } from "@hex-js/hex";
import { Mail } from "@hex-js/hex";
import { createTestClient, useDatabase } from "@hex-js/testing";
import InvitationMail from "#app/Mail/InvitationMail";
import Invitation from "#app/Models/Invitation";
import type Organisation from "#app/Models/Organisation";
import type User from "#app/Models/User";
import { createApp } from "#bootstrap/app";
import OrganisationFactory from "#database/factories/OrganisationFactory";
import UserFactory from "#database/factories/UserFactory";
import { hashOf, invitation, tokenIn } from "#tests/support/invitations";

// An organisation's invitations (S9, H26): GET, POST /api/organisations/{organisation}/invitations, and POST
// …/invitations/{invitation}/resend, DELETE …/invitations/{invitation}. For its owner and admins; each by id, never
// token; another organisation's ids a 404. Each test rolled back.
const app = createApp();
const client = await createTestClient(app);
let mail: MailFake;
let signedInAs: number | null = null;

useDatabase(app);
beforeEach(async () => {
  mail = Mail.fake();
  signedInAs = null;
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
after(() => client.close());

const NOT_ADMIN = "Only the organisation's owner or an admin can do this.";

async function world() {
  const mensah = await OrganisationFactory.new().create({ name: "Mensah & Sons Trading" });
  const bakery = await OrganisationFactory.new().create({ name: "Esi's Bakery" });
  const person = (name: string, organisation: Organisation) =>
    UserFactory.new().create({ name, email: `${name.toLowerCase()}@ledger.test`, current_organisation_id: organisation.id });
  const people = {
    Ama: await person("Ama", mensah),
    Kofi: await person("Kofi", mensah),
    Abena: await person("Abena", mensah),
    Efua: await person("Efua", mensah),
    Esi: await person("Esi", bakery),
  };

  await mensah.related("members").attach(people.Ama, { role: "owner" });
  await mensah.related("members").attach(people.Kofi, { role: "admin" });
  await mensah.related("members").attach(people.Abena, { role: "accountant" });
  await mensah.related("members").attach(people.Efua, { role: "viewer" });
  await bakery.related("members").attach(people.Esi, { role: "owner" });

  return { mensah, bakery, people };
}

async function signIn(user: User) {
  if(signedInAs)
    (await client.postJson("/api/logout")).assertNoContent();

  signedInAs = user.id;
  (await client.postJson("/api/login", { email: user.email, password: "password" })).assertOk();
}

const path = (organisation: Organisation, rest = "") => `/api/organisations/${organisation.id}/invitations${rest}`;

test("inviting: 201, the email lowercased, its link mailed, its token kept only as a hash", async () => {
  const { mensah, people } = await world();

  await signIn(people.Kofi);

  const response = await client.postJson(path(mensah), { email: " Yaw@Example.com ", role: "accountant" });
  const today = new Date().toISOString().slice(0, 10);

  response.assertCreated().assertJson({ email: "yaw@example.com", role: "accountant", invited_by: "Kofi", sent_at: today });
  assert.match(String(response.json("expires_at")), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(JSON.stringify(response.json("")).includes("token"), false);

  mail.assertQueuedTimes(InvitationMail, 1);
  mail.assertQueued(InvitationMail, (sent, message) => {
    const token = tokenIn(sent.url);

    assert.equal(message.to[0]?.address, "yaw@example.com");
    assert.match(sent.url, /^http:\/\/localhost:5173\/invite\?token=[0-9a-f]{64}$/);
    assert.equal(sent.organisation, "Mensah & Sons Trading");
    assert.equal(sent.inviter, "Kofi");

    return token.length == 64;
  });

  const kept = await Invitation.where("email", "yaw@example.com").firstOrFail();
  const [sent] = mail.queued(InvitationMail);

  assert.equal(kept.token, hashOf(tokenIn(sent!.url)));
  assert.notEqual(kept.token, tokenIn(sent!.url));
});

test("the waiting, by email, with who sent them and when they expire, never a token: for the owner and admins", async () => {
  const { mensah, people } = await world();

  await invitation(mensah, people.Ama, "zed@example.com", "viewer");
  await invitation(mensah, people.Kofi, "abe@example.com", "admin", 10);

  await signIn(people.Kofi);

  const response = await client.getJson(path(mensah));

  response.assertOk();
  assert.deepEqual((response.json("") as { email: string; role: string; invited_by: string }[]).map((one) => [one.email, one.role, one.invited_by]), [
    ["abe@example.com", "admin", "Kofi"],
    ["zed@example.com", "viewer", "Ama"],
  ]);
  assert.equal(JSON.stringify(response.json("")).includes("token"), false);
  assert.equal(JSON.stringify(response.json("")).includes(hashOf("")), false);
});

test("an accountant, a viewer: 403 in the stub's words on every call, before their input is looked at", async () => {
  const { mensah, people } = await world();
  const { invitation: waiting } = await invitation(mensah, people.Ama, "zed@example.com");

  for(const user of [people.Abena, people.Efua]) {
    await signIn(user);

    (await client.getJson(path(mensah))).assertForbidden().assertJsonPath("message", NOT_ADMIN);
    (await client.postJson(path(mensah), {})).assertForbidden().assertJsonPath("message", NOT_ADMIN);
    (await client.postJson(path(mensah, `/${waiting.id}/resend`))).assertForbidden().assertJsonPath("message", NOT_ADMIN);
    (await client.deleteJson(path(mensah, `/${waiting.id}`))).assertForbidden().assertJsonPath("message", NOT_ADMIN);
  }

  assert.equal(await Invitation.count(), 1);
  mail.assertNothingQueued();
});

test("an email and a role, or it's asked again, in the stub's words", async () => {
  const { mensah, people } = await world();

  await signIn(people.Ama);

  (await client.postJson(path(mensah), { email: "not-an-email", role: "viewer" }))
    .assertUnprocessable().assertJsonPath("errors.email.0", "Enter an email address, like kofi@example.com.");
  (await client.postJson(path(mensah), { email: "yaw@example.com", role: "owner" }))
    .assertUnprocessable().assertJsonPath("errors.role.0", "Choose admin, accountant or viewer.");
  (await client.postJson(path(mensah), { email: "yaw@example.com" })).assertUnprocessable().assertJsonValidationErrors(["role"]);
  (await client.postJson(path(mensah), {})).assertUnprocessable().assertJsonValidationErrors(["email", "role"]);
  mail.assertNothingQueued();
});

test("not someone who's in already, nor invited already: whatever the email's case", async () => {
  const { mensah, people } = await world();

  await signIn(people.Ama);

  (await client.postJson(path(mensah), { email: "KOFI@ledger.test", role: "viewer" }))
    .assertUnprocessable().assertJsonPath("errors.email.0", "Kofi is already in Mensah & Sons Trading.");

  (await client.postJson(path(mensah), { email: "yaw@example.com", role: "viewer" })).assertCreated();
  (await client.postJson(path(mensah), { email: "Yaw@Example.com", role: "admin" }))
    .assertUnprocessable().assertJsonPath("errors.email.0", "This email has been invited already: resend that invitation instead.");

  assert.equal(await Invitation.count(), 1);
  mail.assertQueuedTimes(InvitationMail, 1);
});

test("someone in another organisation, with an account, is invited all the same", async () => {
  const { mensah, people } = await world();

  await signIn(people.Ama);

  (await client.postJson(path(mensah), { email: people.Esi.email, role: "viewer" })).assertCreated();
});

test("sending again: a new link, the old one dead, seven days more — even once it has expired", async () => {
  const { mensah, people } = await world();
  const { invitation: waiting, token: old } = await invitation(mensah, people.Ama, "zed@example.com", "viewer", 9);

  assert.equal(waiting.expired, true);
  await signIn(people.Kofi);

  const response = await client.postJson(path(mensah, `/${waiting.id}/resend`));

  response.assertOk().assertJson({ id: waiting.id, email: "zed@example.com", invited_by: "Ama" });
  assert.equal(response.json("sent_at"), new Date().toISOString().slice(0, 10));

  mail.assertQueuedTimes(InvitationMail, 1);

  const [sent] = mail.queued(InvitationMail);
  const fresh = tokenIn(sent!.url);

  assert.notEqual(fresh, old);
  assert.equal(await Invitation.byToken(old), null);
  assert.equal((await Invitation.byToken(fresh))?.expired, false);
});

test("taking one back: 204, its link dead", async () => {
  const { mensah, people } = await world();
  const { invitation: waiting, token } = await invitation(mensah, people.Ama, "zed@example.com");

  await signIn(people.Kofi);
  (await client.deleteJson(path(mensah, `/${waiting.id}`))).assertNoContent();

  assert.equal(await Invitation.byToken(token), null);
  assert.equal(await Invitation.count(), 0);
  (await client.deleteJson(path(mensah, `/${waiting.id}`))).assertNotFound();
});

test("another organisation's ids are not found, on every call (H26)", async () => {
  const { mensah, bakery, people } = await world();
  const { invitation: theirs } = await invitation(bakery, people.Esi, "zed@example.com");

  await signIn(people.Ama);

  (await client.getJson(path(bakery))).assertNotFound();
  (await client.postJson(path(bakery), { email: "yaw@example.com", role: "viewer" })).assertNotFound();
  (await client.postJson(path(bakery, `/${theirs.id}/resend`))).assertNotFound();
  (await client.deleteJson(path(bakery, `/${theirs.id}`))).assertNotFound();

  // …and the bakery's invitation, named in Mensah's path, isn't one of Mensah's.
  (await client.postJson(path(mensah, `/${theirs.id}/resend`))).assertNotFound();
  (await client.deleteJson(path(mensah, `/${theirs.id}`))).assertNotFound();
  assert.equal(await Invitation.count(), 1);
  mail.assertNothingQueued();
});

test("not signed in: 401 on each", async () => {
  const { mensah, people } = await world();
  const { invitation: waiting } = await invitation(mensah, people.Ama, "zed@example.com");

  (await client.getJson(path(mensah))).assertUnauthorised();
  (await client.postJson(path(mensah), { email: "yaw@example.com", role: "viewer" })).assertUnauthorised();
  (await client.postJson(path(mensah, `/${waiting.id}/resend`))).assertUnauthorised();
  (await client.deleteJson(path(mensah, `/${waiting.id}`))).assertUnauthorised();
});
