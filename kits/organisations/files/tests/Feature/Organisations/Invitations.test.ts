import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import type { MailFake } from "@coven-js/coven";
import { Mail } from "@coven-js/coven";
import { createTestClient, useDatabase } from "@coven-js/testing";
import InvitationMail from "#app/Mail/InvitationMail";
import Invitation from "#app/Models/Invitation";
import type Organisation from "#app/Models/Organisation";
import type User from "#app/Models/User";
import { createApp } from "#bootstrap/app";
import OrganisationFactory from "#database/factories/OrganisationFactory";
import UserFactory from "#database/factories/UserFactory";
import { hashOf, invitation, tokenIn } from "#tests/support/invitations";

// An organisation's invitations: GET, POST /api/organisations/{organisation}/invitations, and POST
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
  const owusu = await OrganisationFactory.new().create({ name: "Owusu & Sons Trading" });
  const bakery = await OrganisationFactory.new().create({ name: "Esi's Bakery" });
  const person = (name: string, organisation: Organisation) =>
    UserFactory.new().create({ name, email: `${name.toLowerCase()}@example.test`, current_organisation_id: organisation.id });
  const people = {
    Ama: await person("Ama", owusu),
    Kofi: await person("Kofi", owusu),
    Abena: await person("Abena", owusu),
    Efua: await person("Efua", owusu),
    Esi: await person("Esi", bakery),
  };

  await owusu.related("members").attach(people.Ama, { role: "owner" });
  await owusu.related("members").attach(people.Kofi, { role: "admin" });
  await owusu.related("members").attach(people.Abena, { role: "member" });
  await owusu.related("members").attach(people.Efua, { role: "member" });
  await bakery.related("members").attach(people.Esi, { role: "owner" });

  return { owusu, bakery, people };
}

async function signIn(user: User) {
  if(signedInAs)
    (await client.postJson("/api/logout")).assertNoContent();

  signedInAs = user.id;
  (await client.postJson("/api/login", { email: user.email, password: "password" })).assertOk();
}

const path = (organisation: Organisation, rest = "") => `/api/organisations/${organisation.id}/invitations${rest}`;

test("inviting: 201, the email lowercased, its link mailed, its token kept only as a hash", async () => {
  const { owusu, people } = await world();

  await signIn(people.Kofi);

  const response = await client.postJson(path(owusu), { email: " Yaw@Example.com ", role: "member" });
  const today = new Date().toISOString().slice(0, 10);

  response.assertCreated().assertJson({ email: "yaw@example.com", role: "member", invited_by: "Kofi", sent_at: today });
  assert.match(String(response.json("expires_at")), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(JSON.stringify(response.json("")).includes("token"), false);

  mail.assertQueuedTimes(InvitationMail, 1);
  mail.assertQueued(InvitationMail, (sent, message) => {
    const token = tokenIn(sent.url);

    assert.equal(message.to[0]?.address, "yaw@example.com");
    assert.match(sent.url, /^http:\/\/localhost:5173\/invite\?token=[0-9a-f]{64}$/);
    assert.equal(sent.organisation, "Owusu & Sons Trading");
    assert.equal(sent.inviter, "Kofi");

    return token.length == 64;
  });

  const kept = await Invitation.where("email", "yaw@example.com").firstOrFail();
  const [sent] = mail.queued(InvitationMail);

  assert.equal(kept.token, hashOf(tokenIn(sent!.url)));
  assert.notEqual(kept.token, tokenIn(sent!.url));
});

test("the waiting, by email, with who sent them and when they expire, never a token: for the owner and admins", async () => {
  const { owusu, people } = await world();

  await invitation(owusu, people.Ama, "zed@example.com", "member");
  await invitation(owusu, people.Kofi, "abe@example.com", "admin", 10);

  await signIn(people.Kofi);

  const response = await client.getJson(path(owusu));

  response.assertOk();
  assert.deepEqual((response.json("") as { email: string; role: string; invited_by: string }[]).map((one) => [one.email, one.role, one.invited_by]), [
    ["abe@example.com", "admin", "Kofi"],
    ["zed@example.com", "member", "Ama"],
  ]);
  assert.equal(JSON.stringify(response.json("")).includes("token"), false);
  assert.equal(JSON.stringify(response.json("")).includes(hashOf("")), false);
});

test("a member: 403 in the stub's words on every call, before their input is looked at", async () => {
  const { owusu, people } = await world();
  const { invitation: waiting } = await invitation(owusu, people.Ama, "zed@example.com");

  for(const user of [people.Abena, people.Efua]) {
    await signIn(user);

    (await client.getJson(path(owusu))).assertForbidden().assertJsonPath("message", NOT_ADMIN);
    (await client.postJson(path(owusu), {})).assertForbidden().assertJsonPath("message", NOT_ADMIN);
    (await client.postJson(path(owusu, `/${waiting.id}/resend`))).assertForbidden().assertJsonPath("message", NOT_ADMIN);
    (await client.deleteJson(path(owusu, `/${waiting.id}`))).assertForbidden().assertJsonPath("message", NOT_ADMIN);
  }

  assert.equal(await Invitation.count(), 1);
  mail.assertNothingQueued();
});

test("an email and a role, or it's asked again, in the stub's words", async () => {
  const { owusu, people } = await world();

  await signIn(people.Ama);

  (await client.postJson(path(owusu), { email: "not-an-email", role: "member" }))
    .assertUnprocessable().assertJsonPath("errors.email.0", "Enter an email address, like kofi@example.com.");
  (await client.postJson(path(owusu), { email: "yaw@example.com", role: "owner" }))
    .assertUnprocessable().assertJsonPath("errors.role.0", "Choose admin or member.");
  (await client.postJson(path(owusu), { email: "yaw@example.com" })).assertUnprocessable().assertJsonValidationErrors(["role"]);
  (await client.postJson(path(owusu), {})).assertUnprocessable().assertJsonValidationErrors(["email", "role"]);
  mail.assertNothingQueued();
});

test("not someone who's in already, nor invited already: whatever the email's case", async () => {
  const { owusu, people } = await world();

  await signIn(people.Ama);

  (await client.postJson(path(owusu), { email: "KOFI@example.test", role: "member" }))
    .assertUnprocessable().assertJsonPath("errors.email.0", "Kofi is already in Owusu & Sons Trading.");

  (await client.postJson(path(owusu), { email: "yaw@example.com", role: "member" })).assertCreated();
  (await client.postJson(path(owusu), { email: "Yaw@Example.com", role: "admin" }))
    .assertUnprocessable().assertJsonPath("errors.email.0", "This email has been invited already: resend that invitation instead.");

  assert.equal(await Invitation.count(), 1);
  mail.assertQueuedTimes(InvitationMail, 1);
});

test("someone in another organisation, with an account, is invited all the same", async () => {
  const { owusu, people } = await world();

  await signIn(people.Ama);

  (await client.postJson(path(owusu), { email: people.Esi.email, role: "member" })).assertCreated();
});

test("sending again: a new link, the old one dead, seven days more — even once it has expired", async () => {
  const { owusu, people } = await world();
  const { invitation: waiting, token: old } = await invitation(owusu, people.Ama, "zed@example.com", "member", 9);

  assert.equal(waiting.expired, true);
  await signIn(people.Kofi);

  const response = await client.postJson(path(owusu, `/${waiting.id}/resend`));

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
  const { owusu, people } = await world();
  const { invitation: waiting, token } = await invitation(owusu, people.Ama, "zed@example.com");

  await signIn(people.Kofi);
  (await client.deleteJson(path(owusu, `/${waiting.id}`))).assertNoContent();

  assert.equal(await Invitation.byToken(token), null);
  assert.equal(await Invitation.count(), 0);
  (await client.deleteJson(path(owusu, `/${waiting.id}`))).assertNotFound();
});

test("another organisation's ids are not found, on every call", async () => {
  const { owusu, bakery, people } = await world();
  const { invitation: theirs } = await invitation(bakery, people.Esi, "zed@example.com");

  await signIn(people.Ama);

  (await client.getJson(path(bakery))).assertNotFound();
  (await client.postJson(path(bakery), { email: "yaw@example.com", role: "member" })).assertNotFound();
  (await client.postJson(path(bakery, `/${theirs.id}/resend`))).assertNotFound();
  (await client.deleteJson(path(bakery, `/${theirs.id}`))).assertNotFound();

  // …and the bakery's invitation, named in Owusu's path, isn't one of Owusu's.
  (await client.postJson(path(owusu, `/${theirs.id}/resend`))).assertNotFound();
  (await client.deleteJson(path(owusu, `/${theirs.id}`))).assertNotFound();
  assert.equal(await Invitation.count(), 1);
  mail.assertNothingQueued();
});

test("not signed in: 401 on each", async () => {
  const { owusu, people } = await world();
  const { invitation: waiting } = await invitation(owusu, people.Ama, "zed@example.com");

  (await client.getJson(path(owusu))).assertUnauthorised();
  (await client.postJson(path(owusu), { email: "yaw@example.com", role: "member" })).assertUnauthorised();
  (await client.postJson(path(owusu, `/${waiting.id}/resend`))).assertUnauthorised();
  (await client.deleteJson(path(owusu, `/${waiting.id}`))).assertUnauthorised();
});
