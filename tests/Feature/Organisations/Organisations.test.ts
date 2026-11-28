import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { createTestClient, useDatabase } from "@hex-js/testing";
import Membership from "#app/Models/Membership";
import Organisation from "#app/Models/Organisation";
import { createApp } from "#bootstrap/app";
import OrganisationFactory from "#database/factories/OrganisationFactory";
import UserFactory from "#database/factories/UserFactory";

// Starting an organisation and working in another (S12): POST /api/organisations, PUT /api/user/organisation.
// Each test rolled back.
const app = createApp();
const client = await createTestClient(app);

useDatabase(app);
beforeEach(async () => {
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
after(() => client.close());

// Ama, working in Mensah & Sons Trading (her own), and a member of Adjoa's Bakery; Esi's Studio is no one of hers.
async function world() {
  const mensah = await OrganisationFactory.new().create({ name: "Mensah & Sons Trading" });
  const bakery = await OrganisationFactory.new().create({ name: "Adjoa's Bakery" });
  const studio = await OrganisationFactory.new().create({ name: "Esi's Studio" });
  const ama = await UserFactory.new().create({ email: "ama@mensah.test", current_organisation_id: mensah.id });

  await mensah.related("members").attach(ama, { role: "owner" });
  await bakery.related("members").attach(ama, { role: "accountant" });

  return { mensah, bakery, studio, ama };
}

async function signIn(email = "ama@mensah.test") {
  (await client.postJson("/api/login", { email, password: "password" })).assertOk();
}

test("starting one: 201, the user as the API has them, owning it and working in it", async () => {
  const { ama } = await world();

  await signIn();

  const response = await client.postJson("/api/organisations", { name: "  Ama's Farm ", currency: "USD" });

  response.assertCreated();

  const made = await Organisation.where("name", "Ama's Farm").firstOrFail();

  assert.equal(made.currency, "USD");
  assert.equal(made.fiscal_year_start, 1);
  response.assertJsonPath("current_organisation_id", made.id);
  assert.deepEqual((response.json("organisations") as { name: string; role: string }[]).map((one) => [one.name, one.role]), [
    ["Adjoa's Bakery", "accountant"],
    ["Ama's Farm", "owner"],
    ["Mensah & Sons Trading", "owner"],
  ]);
  assert.equal((await Membership.of(ama, made.id))?.role, "owner");
  assert.equal((await ama.fresh())?.current_organisation_id, made.id);
});

test("…someone in none can start one; not signed in: 401", async () => {
  (await client.postJson("/api/organisations", { name: "Ama's Farm", currency: "GHS" })).assertUnauthorised();

  await UserFactory.new().create({ email: "kofi@mensah.test", current_organisation_id: null });
  await signIn("kofi@mensah.test");
  (await client.postJson("/api/organisations", { name: "Kofi's Shop", currency: "GHS" })).assertCreated();
});

test("a name missing or blank, a currency that isn't listed: 422 on its field, in the stub's words; nothing's made", async () => {
  await world();
  await signIn();

  (await client.postJson("/api/organisations", { name: "   ", currency: "GHS" }))
    .assertUnprocessable().assertJsonValidationErrors({ name: "Enter the organisation's name." });
  (await client.postJson("/api/organisations", { name: "Ama's Farm", currency: "XXX" }))
    .assertUnprocessable().assertJsonValidationErrors({ currency: "Choose one of the currencies listed." });
  (await client.postJson("/api/organisations", { name: "Ama's Farm" }))
    .assertUnprocessable().assertJsonValidationErrors({ currency: "Choose one of the currencies listed." });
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
  const { mensah, studio, ama } = await world();

  await signIn();
  (await client.putJson("/api/user/organisation", { organisation: studio.id }))
    .assertNotFound().assertJsonPath("message", "You're not a member of that organisation.");
  (await client.putJson("/api/user/organisation", { organisation: 999999 })).assertNotFound();
  assert.equal((await ama.fresh())?.current_organisation_id, mensah.id);
});

test("no organisation named, or not signed in", async () => {
  await world();

  (await client.putJson("/api/user/organisation", { organisation: 1 })).assertUnauthorised();
  await signIn();
  (await client.putJson("/api/user/organisation", {})).assertUnprocessable().assertJsonValidationErrors(["organisation"]);
});
