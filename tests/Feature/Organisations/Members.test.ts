import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { createTestClient, useDatabase } from "@hex-js/testing";
import Membership from "#app/Models/Membership";
import type Organisation from "#app/Models/Organisation";
import User from "#app/Models/User";
import { createApp } from "#bootstrap/app";
import OrganisationFactory from "#database/factories/OrganisationFactory";
import UserFactory from "#database/factories/UserFactory";

// An organisation's members (S5, S10, H26): GET, PATCH, DELETE /api/organisations/{organisation}/members…,
// POST …/members/{user}/ownership, DELETE …/membership. Who may, in the stub's words; and another organisation's
// ids are a 404 on each. Each test rolled back.
const app = createApp();
const client = await createTestClient(app);

useDatabase(app);
beforeEach(async () => {
  signedInAs = null;
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
after(() => client.close());

let signedInAs: number | null = null;

const NOT_ADMIN = "Only the organisation's owner or an admin can do this.";

// Mensah & Sons, one person in each role by name (and a second admin, Yaw), and Esi's Bakery, whose only member,
// Esi, is none of theirs.
async function world() {
  const mensah = await OrganisationFactory.new().create({ name: "Mensah & Sons Trading" });
  const bakery = await OrganisationFactory.new().create({ name: "Esi's Bakery" });
  const person = (name: string, organisation: Organisation, domain: string) =>
    UserFactory.new().create({ name, email: `${name.toLowerCase()}@${domain}`, current_organisation_id: organisation.id });
  const people = {
    Ama: await person("Ama", mensah, "mensah.test"),
    Kofi: await person("Kofi", mensah, "mensah.test"),
    Yaw: await person("Yaw", mensah, "mensah.test"),
    Abena: await person("Abena", mensah, "mensah.test"),
    Efua: await person("Efua", mensah, "mensah.test"),
    Esi: await person("Esi", bakery, "bakery.test"),
  };

  await mensah.related("members").attach(people.Ama, { role: "owner" });
  await mensah.related("members").attach(people.Kofi, { role: "admin" });
  await mensah.related("members").attach(people.Yaw, { role: "admin" });
  await mensah.related("members").attach(people.Abena, { role: "accountant" });
  await mensah.related("members").attach(people.Efua, { role: "viewer" });
  await bakery.related("members").attach(people.Esi, { role: "owner" });

  return { mensah, bakery, people };
}

// Signs in as them, whoever the client was before.
async function signIn(user: User) {
  if(signedInAs)
    (await client.postJson("/api/logout")).assertNoContent();

  signedInAs = user.id;
  (await client.postJson("/api/login", { email: user.email, password: "password" })).assertOk();
}

const path = (organisation: Organisation, rest = "") => `/api/organisations/${organisation.id}${rest}`;

test("the members, by name, each with their role and which is you: for the owner and admins", async () => {
  const { mensah, people } = await world();

  await signIn(people.Kofi);

  const response = await client.getJson(path(mensah, "/members"));

  response.assertOk();
  assert.deepEqual((response.json("") as { name: string; role: string; you: boolean }[]).map((member) => [member.name, member.role, member.you]), [
    ["Abena", "accountant", false],
    ["Ama", "owner", false],
    ["Efua", "viewer", false],
    ["Kofi", "admin", true],
    ["Yaw", "admin", false],
  ]);
  response.assertJsonPath("0.id", people.Abena.id).assertJsonPath("0.email", "abena@mensah.test");
  assert.equal(JSON.stringify(response.json("")).includes("password"), false);
});

test("…an accountant, a viewer: 403, in the stub's words; not signed in: 401; not a member: 404", async () => {
  const { mensah, people } = await world();

  (await client.getJson(path(mensah, "/members"))).assertUnauthorised();

  for(const name of ["Abena", "Efua"] as const) {
    await signIn(people[name]);
    (await client.getJson(path(mensah, "/members"))).assertForbidden().assertJsonPath("message", NOT_ADMIN);
  }

  await signIn(people.Esi);
  (await client.getJson(path(mensah, "/members"))).assertNotFound();
});

test("the owner changes a role", async () => {
  const { mensah, people } = await world();

  await signIn(people.Ama);

  (await client.patchJson(path(mensah, `/members/${people.Abena.id}`), { role: "viewer" }))
    .assertOk()
    .assertExactJson({ id: people.Abena.id, name: "Abena", email: "abena@mensah.test", role: "viewer", you: false });
  assert.equal((await Membership.of(people.Abena, mensah.id))?.role, "viewer");

  (await client.patchJson(path(mensah, `/members/${people.Kofi.id}`), { role: "accountant" })).assertOk();
});

test("an admin changes an accountant's or a viewer's, never another admin's, the owner's, or their own", async () => {
  const { mensah, people } = await world();

  await signIn(people.Kofi);

  (await client.patchJson(path(mensah, `/members/${people.Efua.id}`), { role: "accountant" })).assertOk();
  (await client.patchJson(path(mensah, `/members/${people.Yaw.id}`), { role: "viewer" }))
    .assertForbidden().assertJsonPath("message", "Only the owner can change or remove an admin.");
  (await client.patchJson(path(mensah, `/members/${people.Ama.id}`), { role: "viewer" }))
    .assertForbidden().assertJsonPath("message", "The owner's role can't change: they'd transfer ownership.");
  (await client.patchJson(path(mensah, `/members/${people.Kofi.id}`), { role: "viewer" }))
    .assertForbidden().assertJsonPath("message", "You can't change your own role.");
  assert.equal((await Membership.of(people.Yaw, mensah.id))?.role, "admin");
});

test("an accountant or a viewer changes no one's role", async () => {
  const { mensah, people } = await world();

  await signIn(people.Abena);
  (await client.patchJson(path(mensah, `/members/${people.Efua.id}`), { role: "admin" })).assertForbidden().assertJsonPath("message", NOT_ADMIN);
  assert.equal((await Membership.of(people.Efua, mensah.id))?.role, "viewer");
});

test("a role is admin, accountant or viewer: owner is transferred, not given; anything else is asked again", async () => {
  const { mensah, people } = await world();

  await signIn(people.Ama);

  (await client.patchJson(path(mensah, `/members/${people.Kofi.id}`), { role: "owner" }))
    .assertUnprocessable().assertJsonPath("errors.role.0", "Ownership is transferred, not given as a role.");
  (await client.patchJson(path(mensah, `/members/${people.Kofi.id}`), { role: "boss" }))
    .assertUnprocessable().assertJsonPath("errors.role.0", "Choose admin, accountant or viewer.");
  (await client.patchJson(path(mensah, `/members/${people.Kofi.id}`), {}))
    .assertUnprocessable().assertJsonPath("errors.role.0", "The role field is required.");
});

test("the owner removes someone: they're out, and no longer work in it", async () => {
  const { mensah, bakery, people } = await world();

  await bakery.related("members").attach(people.Efua, { role: "viewer" });
  await signIn(people.Ama);

  (await client.deleteJson(path(mensah, `/members/${people.Efua.id}`))).assertNoContent();

  assert.equal(await Membership.of(people.Efua, mensah.id), null);
  assert.equal((await User.findOrFail(people.Efua.id)).current_organisation_id, bakery.id);

  (await client.deleteJson(path(mensah, `/members/${people.Abena.id}`))).assertNoContent();
  assert.equal((await User.findOrFail(people.Abena.id)).current_organisation_id, null);
});

test("removing is on the same terms as changing a role", async () => {
  const { mensah, people } = await world();

  await signIn(people.Kofi);

  (await client.deleteJson(path(mensah, `/members/${people.Yaw.id}`))).assertForbidden().assertJsonPath("message", "Only the owner can change or remove an admin.");
  (await client.deleteJson(path(mensah, `/members/${people.Ama.id}`))).assertForbidden();
  (await client.deleteJson(path(mensah, `/members/${people.Kofi.id}`))).assertForbidden();

  await signIn(people.Efua);
  (await client.deleteJson(path(mensah, `/members/${people.Abena.id}`))).assertForbidden().assertJsonPath("message", NOT_ADMIN);
  assert.equal(await Membership.where("organisation_id", mensah.id).count(), 5);
});

test("the owner hands the organisation to an admin, and is an admin", async () => {
  const { mensah, people } = await world();

  await signIn(people.Ama);

  const response = await client.postJson(path(mensah, `/members/${people.Kofi.id}/ownership`));

  response.assertOk().assertJsonPath("id", people.Ama.id).assertJsonPath("organisations.0.role", "admin");
  assert.equal((await Membership.of(people.Kofi, mensah.id))?.role, "owner");
  assert.equal((await Membership.of(people.Ama, mensah.id))?.role, "admin");
});

test("ownership goes to an admin only, from the owner only", async () => {
  const { mensah, people } = await world();

  await signIn(people.Ama);
  (await client.postJson(path(mensah, `/members/${people.Abena.id}/ownership`))).assertForbidden().assertJsonPath("message", "Ownership can only go to an admin.");

  await signIn(people.Kofi);
  (await client.postJson(path(mensah, `/members/${people.Yaw.id}/ownership`))).assertForbidden().assertJsonPath("message", "Only the organisation's owner can do this.");
  assert.equal((await Membership.of(people.Ama, mensah.id))?.role, "owner");
});

test("leaving: out of it, and working in another if this was the one", async () => {
  const { mensah, bakery, people } = await world();

  await bakery.related("members").attach(people.Abena, { role: "accountant" });
  await signIn(people.Abena);

  const response = await client.deleteJson(path(mensah, "/membership"));

  response.assertOk().assertJsonPath("current_organisation_id", bakery.id);
  assert.deepEqual((response.json("organisations") as { id: number }[]).map((organisation) => organisation.id), [bakery.id]);
  assert.equal(await Membership.of(people.Abena, mensah.id), null);
});

test("leaving: not the owner, not your only organisation", async () => {
  const { mensah, people } = await world();

  await signIn(people.Ama);
  (await client.deleteJson(path(mensah, "/membership"))).assertForbidden()
    .assertJsonPath("message", "You own Mensah & Sons Trading: transfer ownership to an admin before you leave.");

  await signIn(people.Efua);
  (await client.deleteJson(path(mensah, "/membership"))).assertForbidden()
    .assertJsonPath("message", "Mensah & Sons Trading is your only organisation, so you can't leave it.");
  assert.ok(await Membership.of(people.Efua, mensah.id));
});

test("another organisation's ids are not found, on every call (H26)", async () => {
  const { mensah, bakery, people } = await world();

  // Ama owns Mensah's; Esi's is the bakery's, whose organisation id and member Ama can't reach.
  await signIn(people.Ama);

  (await client.getJson(path(bakery, "/members"))).assertNotFound();
  (await client.patchJson(path(bakery, `/members/${people.Esi.id}`), { role: "viewer" })).assertNotFound();
  (await client.deleteJson(path(bakery, `/members/${people.Esi.id}`))).assertNotFound();
  (await client.postJson(path(bakery, `/members/${people.Esi.id}/ownership`))).assertNotFound();
  (await client.deleteJson(path(bakery, "/membership"))).assertNotFound();

  // …and a member of the bakery, named in Mensah's path, isn't one of Mensah's.
  (await client.patchJson(path(mensah, `/members/${people.Esi.id}`), { role: "viewer" })).assertNotFound();
  (await client.deleteJson(path(mensah, `/members/${people.Esi.id}`))).assertNotFound();
  (await client.postJson(path(mensah, `/members/${people.Esi.id}/ownership`))).assertNotFound();
  (await client.patchJson(path(mensah, "/members/999999"), { role: "viewer" })).assertNotFound();
  assert.equal((await Membership.of(people.Esi, bakery.id))?.role, "owner");
});

test("not signed in: 401 on each", async () => {
  const { mensah, people } = await world();

  (await client.patchJson(path(mensah, `/members/${people.Kofi.id}`), { role: "viewer" })).assertUnauthorised();
  (await client.deleteJson(path(mensah, `/members/${people.Kofi.id}`))).assertUnauthorised();
  (await client.postJson(path(mensah, `/members/${people.Kofi.id}/ownership`))).assertUnauthorised();
  (await client.deleteJson(path(mensah, "/membership"))).assertUnauthorised();
});
