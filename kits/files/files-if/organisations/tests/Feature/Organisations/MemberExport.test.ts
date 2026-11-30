import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { createTestClient, useDatabase } from "@coven-js/testing";
import { createApp } from "#bootstrap/app";
import OrganisationFactory from "#database/factories/OrganisationFactory";
import UserFactory from "#database/factories/UserFactory";

// The members of an organisation as a file (an example of Files): GET /api/organisations/{organisation}/members/export?format=csv|xlsx|pdf, for its owner and admins; anyone else is refused, and
// someone outside it is told it isn't there. Each test is rolled back.
const app = createApp();
const client = await createTestClient(app);

useDatabase(app);
beforeEach(async () => {
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
after(() => client.close());

async function acme() {
  const organisation = await OrganisationFactory.new().create({ name: "Acme" });
  const ama = await UserFactory.new().create({ name: "Ama Owusu", email: "ama@example.test", current_organisation_id: organisation.id });
  const kofi = await UserFactory.new().create({ name: "Kofi Boateng", email: "kofi@example.test", current_organisation_id: organisation.id });

  await organisation.related("members").attach(ama, { role: "owner" });
  await organisation.related("members").attach(kofi, { role: "member" });

  return organisation;
}

const signIn = async (email: string) => (await client.postJson("/api/login", { email, password: "password" })).assertOk();

test("the owner takes the members as csv, xlsx and pdf, each named members.<format>", async () => {
  const organisation = await acme();

  await signIn("ama@example.test");

  const csv = (await client.getJson(`/api/organisations/${organisation.id}/members/export?format=csv`)).assertOk();

  assert.match(String(csv.headers.get("content-disposition")), /filename="members\.csv"/);
  assert.ok(csv.bytes().toString("utf8").includes("Ama Owusu,ama@example.test,owner"));
  assert.ok(csv.bytes().toString("utf8").includes("Kofi Boateng,kofi@example.test,member"));
  assert.equal((await client.getJson(`/api/organisations/${organisation.id}/members/export?format=xlsx`)).assertOk().bytes().subarray(0, 2).toString(), "PK");
  assert.equal((await client.getJson(`/api/organisations/${organisation.id}/members/export?format=pdf`)).assertOk().bytes().subarray(0, 5).toString(), "%PDF-");
});

test("a format that isn't one: 422; a member who isn't an admin: 403; someone outside it, or no one: 404 and 401", async () => {
  const organisation = await acme();

  (await client.getJson(`/api/organisations/${organisation.id}/members/export?format=csv`)).assertStatus(401);
  await signIn("ama@example.test");
  (await client.getJson(`/api/organisations/${organisation.id}/members/export?format=docx`)).assertJsonValidationErrors(["format"]);
  await client.postJson("/api/logout");
  await signIn("kofi@example.test");
  (await client.getJson(`/api/organisations/${organisation.id}/members/export?format=csv`)).assertForbidden();
  await client.postJson("/api/logout");
  await UserFactory.new().create({ email: "stranger@example.test" });
  await signIn("stranger@example.test");
  (await client.getJson(`/api/organisations/${organisation.id}/members/export?format=csv`)).assertNotFound();
});
