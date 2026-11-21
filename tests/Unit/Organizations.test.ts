import assert from "node:assert/strict";
import { test } from "node:test";
import { useDatabase } from "@hex-js/testing";
import Organisation from "#app/Models/Organisation";
import User from "#app/Models/User";
import { createApp } from "#bootstrap/app";
import OrganisationFactory from "#database/factories/OrganisationFactory";
import UserFactory from "#database/factories/UserFactory";

// Organizations and their members, on the test database: each test rolled back after it.
useDatabase(createApp());

test("an organization's members, each with their role", async () => {
  const organization = await OrganisationFactory.new().create({ name: "Mensah & Sons Trading" });
  const ama = await UserFactory.new().create({ name: "Ama" });
  const others = await UserFactory.new().count(2).sequence({ name: "Kofi" }, { name: "Esi" }).create();

  await organization.related("members").attach(ama, { role: "owner" });
  await organization.related("members").attach(others, { role: "accountant" });

  const loaded = await Organisation.with("members").findOrFail(organization.id);

  assert.deepEqual(loaded.members.sortBy("name").map((member) => `${member.name}: ${member.pivot.role}`).all(), ["Ama: owner", "Esi: accountant", "Kofi: accountant"]);
});

test("…and nothing is left of the test before", async () => {
  assert.equal(await Organisation.count(), 0);
  assert.equal(await User.count(), 0);
});

test("a user's organizations, and the one they're working in", async () => {
  const mensah = await OrganisationFactory.new().create();
  const bakery = await OrganisationFactory.new().create();
  const ama = await UserFactory.new().create({ current_organization_id: bakery.id });

  await ama.related("organizations").sync({ [mensah.id]: { role: "owner" }, [bakery.id]: { role: "accountant" } });

  const loaded = await User.with("organizations", "currentOrganization").findOrFail(ama.id);

  assert.equal(loaded.currentOrganization?.id, bakery.id);
  assert.deepEqual(loaded.organizations.pluck("id").all().sort(), [mensah.id, bakery.id].sort());
  assert.equal(loaded.organizations.firstWhere("id", mensah.id)?.pivot.role, "owner");
});

test("a user's password is hashed, never in their JSON; verified until unverified", async () => {
  const user = await UserFactory.new().unverified().create();

  assert.equal(user.verified, false);
  assert.equal("password" in user.toJSON(), false);
  assert.match(user.password, /^\$scrypt\$/);
  assert.equal((await UserFactory.new().create()).verified, true);
});
