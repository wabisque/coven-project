import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { createTestClient, useDatabase } from "@coven-js/testing";
import Membership from "#app/Models/Membership";
import Organisation from "#app/Models/Organisation";
import { createApp } from "#bootstrap/app";
import OrganisationFactory from "#database/factories/OrganisationFactory";
import UserFactory from "#database/factories/UserFactory";

// Starting an organisation and working in another: POST /api/organisations, PUT /api/user/organisation.
// Each test rolled back.
const app = createApp();
const client = await createTestClient(app);

useDatabase(app);
beforeEach(async () => {
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
after(() => client.close());

// Ama, working in Owusu & Sons Trading (her own), and a member of Adjoa's Bakery; Esi's Studio is no one of hers.
async function world() {
  const owusu = await OrganisationFactory.new().create({ name: "Owusu & Sons Trading" });
  const bakery = await OrganisationFactory.new().create({ name: "Adjoa's Bakery" });
  const studio = await OrganisationFactory.new().create({ name: "Esi's Studio" });
  const ama = await UserFactory.new().create({ email: "ama@example.test", current_organisation_id: owusu.id });

  await owusu.related("members").attach(ama, { role: "owner" });
  await bakery.related("members").attach(ama, { role: "member" });

  return { owusu, bakery, studio, ama };
}

async function signIn(email = "ama@example.test") {
  (await client.postJson("/api/login", { email, password: "password" })).assertOk();
}

test("starting one: 201, the user as the API has them, owning it and working in it", async () => {
  const { ama } = await world();

  await signIn();

  const response = await client.postJson("/api/organisations", { name: "  Ama's Farm " });

  response.assertCreated();

  const made = await Organisation.where("name", "Ama's Farm").firstOrFail();

  response.assertJsonPath("current_organisation_id", made.id);
  assert.deepEqual((response.json("organisations") as { name: string; role: string }[]).map((one) => [one.name, one.role]), [
    ["Adjoa's Bakery", "member"],
    ["Ama's Farm", "owner"],
    ["Owusu & Sons Trading", "owner"],
  ]);
  assert.equal((await Membership.of(ama, made.id))?.role, "owner");
  assert.equal((await ama.fresh())?.current_organisation_id, made.id);
});

test("…someone in none can start one; not signed in: 401", async () => {
  (await client.postJson("/api/organisations", { name: "Ama's Farm" })).assertUnauthorised();

  await UserFactory.new().create({ email: "kofi@example.test", current_organisation_id: null });
  await signIn("kofi@example.test");
  (await client.postJson("/api/organisations", { name: "Kofi's Shop" })).assertCreated();
});

test("a name missing or blank: 422 on its field, in words; nothing's made", async () => {
  await world();
  await signIn();

  (await client.postJson("/api/organisations", { name: "   " }))
    .assertUnprocessable().assertJsonValidationErrors({ name: "Enter the organisation's name." });
  (await client.postJson("/api/organisations", {}))
    .assertUnprocessable().assertJsonValidationErrors(["name"]);
  assert.equal(await Organisation.where("name", "Ama's Farm").exists(), false);
});

test("working in another of theirs: the user, now working in it", async () => {
  const { bakery, ama } = await world();

  await signIn();
  (await client.putJson("/api/user/organisation", { organisation: bakery.id }))
    .assertOk()
    .assertJsonPath("current_organisation_id", bakery.id)
    .assertJsonPath("organisations.0.name", "Adjoa's Bakery");
  assert.equal((await ama.fresh())?.current_organisation_id, bakery.id);
});

test("one they aren't in, or one that isn't there: 404, alike, and nothing changes", async () => {
  const { owusu, studio, ama } = await world();

  await signIn();
  (await client.putJson("/api/user/organisation", { organisation: studio.id }))
    .assertNotFound().assertJsonPath("message", "You're not a member of that organisation.");
  (await client.putJson("/api/user/organisation", { organisation: 999999 })).assertNotFound();
  assert.equal((await ama.fresh())?.current_organisation_id, owusu.id);
});

test("no organisation named, or not signed in", async () => {
  await world();

  (await client.putJson("/api/user/organisation", { organisation: 1 })).assertUnauthorised();
  await signIn();
  (await client.putJson("/api/user/organisation", {})).assertUnprocessable().assertJsonValidationErrors(["organisation"]);
});
