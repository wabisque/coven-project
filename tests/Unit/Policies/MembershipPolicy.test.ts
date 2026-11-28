import assert from "node:assert/strict";
import { test } from "node:test";
import { Gate } from "@hex-js/hex";
import { useDatabase } from "@hex-js/testing";
import Membership from "#app/Models/Membership";
import type User from "#app/Models/User";
import { createApp } from "#bootstrap/app";
import OrganisationFactory from "#database/factories/OrganisationFactory";
import UserFactory from "#database/factories/UserFactory";

// Who may do what to the members (S5, S10, H25): the owner and admins, never the owner or yourself, an admin
// never another admin; leaving; handing ownership over. In the stub's words. Each test rolled back.
useDatabase(createApp());

type Role = Membership["role"];

// An organisation with a person for each role named, each in it as that role: by their first name.
async function organisationOf(...roles: Role[]) {
  const organisation = await OrganisationFactory.new().create({ name: "Mensah & Sons Trading" });
  const people: Partial<Record<Role, User>> = {};
  const places: Partial<Record<Role, Membership>> = {};

  for(const role of roles) {
    const user = await UserFactory.new().create({ name: role });

    await organisation.related("members").attach(user, { role });
    people[role] = user;
    places[role] = (await Membership.of(user, organisation.id))!;
  }

  return { organisation, people: people as Record<Role, User>, places: places as Record<Role, Membership> };
}

async function said(user: User, ability: "update" | "delete" | "transfer" | "leave", membership: Membership) {
  const response = await Gate.forUser(user).inspect(ability, membership);

  return response.allowed() ? "allowed" : response.message();
}

test("the owner changes or removes an admin, an accountant, a viewer", async () => {
  const { people, places } = await organisationOf("owner", "admin", "accountant", "viewer");

  for(const role of ["admin", "accountant", "viewer"] as const)
    for(const ability of ["update", "delete"] as const)
      assert.equal(await said(people.owner, ability, places[role]), "allowed", `${ability} ${role}`);
});

test("an admin changes or removes an accountant or a viewer, but never another admin", async () => {
  const { organisation, people, places } = await organisationOf("owner", "admin", "accountant", "viewer");
  const other = await UserFactory.new().create();

  await organisation.related("members").attach(other, { role: "admin" });

  assert.equal(await said(people.admin, "update", places.accountant), "allowed");
  assert.equal(await said(people.admin, "delete", places.viewer), "allowed");
  assert.equal(await said(people.admin, "update", (await Membership.of(other, organisation.id))!), "Only the owner can change or remove an admin.");
  assert.equal(await said(people.admin, "delete", (await Membership.of(other, organisation.id))!), "Only the owner can change or remove an admin.");
});

test("never the owner, nor yourself", async () => {
  const { people, places } = await organisationOf("owner", "admin", "accountant");

  assert.equal(await said(people.admin, "update", places.owner), "The owner's role can't change: they'd transfer ownership.");
  assert.equal(await said(people.owner, "delete", places.owner), "The owner's role can't change: they'd transfer ownership.");
  assert.equal(await said(people.admin, "delete", places.admin), "You can't change your own role.");
});

test("an accountant, a viewer, or someone from outside: only the owner or an admin", async () => {
  const { people, places } = await organisationOf("owner", "accountant", "viewer");
  const stranger = await UserFactory.new().create();

  for(const user of [people.accountant, people.viewer, stranger])
    assert.equal(await said(user, "update", places.accountant), "Only the organisation's owner or an admin can do this.");
});

test("ownership goes from the owner to an admin alone", async () => {
  const { people, places } = await organisationOf("owner", "admin", "accountant");

  assert.equal(await said(people.owner, "transfer", places.admin), "allowed");
  assert.equal(await said(people.owner, "transfer", places.accountant), "Ownership can only go to an admin.");
  assert.equal(await said(people.admin, "transfer", places.admin), "Only the organisation's owner can do this.");
  assert.equal(await said(people.accountant, "transfer", places.admin), "Only the organisation's owner can do this.");
});

test("leaving: not the owner, not your only organisation", async () => {
  const { people, places } = await organisationOf("owner", "admin");

  assert.equal(await said(people.owner, "leave", places.owner), "You own Mensah & Sons Trading: transfer ownership to an admin before you leave.");
  assert.equal(await said(people.admin, "leave", places.admin), "Mensah & Sons Trading is your only organisation, so you can't leave it.");

  const bakery = await OrganisationFactory.new().create();

  await bakery.related("members").attach(people.admin, { role: "viewer" });
  assert.equal(await said(people.admin, "leave", places.admin), "allowed");
  assert.equal(await said(people.owner, "leave", places.admin), "You're not a member of that organisation.");
});

test("an organisation's members and invitations: its owner and admins", async () => {
  const { organisation, people } = await organisationOf("owner", "admin", "accountant", "viewer");
  const stranger = await UserFactory.new().create();

  for(const role of ["owner", "admin"] as const)
    assert.equal(await Gate.forUser(people[role]).allows("manageMembers", organisation), true, role);

  for(const user of [people.accountant, people.viewer, stranger])
    assert.equal((await Gate.forUser(user).inspect("manageMembers", organisation)).message(), "Only the organisation's owner or an admin can do this.");
});

test("a guest is refused without asking", async () => {
  const { organisation } = await organisationOf("owner");

  assert.equal(await Gate.forUser(null).allows("manageMembers", organisation), false);
});
