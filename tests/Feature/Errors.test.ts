import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { createTestClient, useDatabase } from "@hex-js/testing";
import { createApp } from "#bootstrap/app";
import OrganisationFactory from "#database/factories/OrganisationFactory";
import UserFactory from "#database/factories/UserFactory";

// How the API words what it can't find (ErrorServiceProvider): "That member isn't there." (404) — what Ledger shows — not the query's own
// "No query results for model [Membership] 99.".
const app = createApp();
const client = await createTestClient(app);

useDatabase(app);
beforeEach(async () => {
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
after(() => client.close());

test("what isn't there is 'That … isn't there.', a 404, in words a person reads", async () => {
  const mensah = await OrganisationFactory.new().create({ name: "Mensah & Sons Trading" });
  const ama = await UserFactory.new().create({ name: "Ama Mensah", email: "ama@ledger.test", current_organisation_id: mensah.id });

  await mensah.related("members").attach(ama, { role: "owner" });
  (await client.postJson("/api/login", { email: ama.email, password: "password" })).assertOk();

  const member = await client.deleteJson(`/api/organisations/${mensah.id}/members/99999`);

  member.assertNotFound();
  assert.equal(member.json("message"), "That member isn't there.");

  const contact = await client.getJson(`/api/organisations/${mensah.id}/contacts/99999`);

  contact.assertNotFound();
  assert.equal(contact.json("message"), "That contact isn't there.");

  const note = await client.getJson(`/api/organisations/${mensah.id}/credit-notes/99999`);

  note.assertNotFound();
  assert.equal(note.json("message"), "That credit note isn't there.");
});
