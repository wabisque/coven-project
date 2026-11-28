import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { ModelNotFoundError, Route, Router } from "@hex-js/hex";
import { createTestClient, useDatabase } from "@hex-js/testing";
import Membership from "#app/Models/Membership";
import CurrentOrganisation from "#app/Support/CurrentOrganisation";
import { createApp } from "#bootstrap/app";
import OrganisationFactory from "#database/factories/OrganisationFactory";
import UserFactory from "#database/factories/UserFactory";

// The organisation in the path (H26): `/api/organisations/{organisation}/…` for its members alone, 404 for anyone
// else; what the route gets is the organisation and the user's role in it. The routes here only answer with what
// the middleware gave, under the same group as routes/api.ts's. Each test rolled back.
const app = createApp();
const client = await createTestClient(app);

useDatabase(app);
beforeEach(async () => {
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
after(() => client.close());

// A controller as the real ones will be: bound in the request's scope, given the organisation it's for.
class WhoAmIController {
  private readonly current: CurrentOrganisation;

  constructor(current: CurrentOrganisation) {
    this.current = current;
  }

  show() {
    return { organisation: this.current.organisation.id, role: this.current.role };
  }
}

app.bind(WhoAmIController, (scope) => new WhoAmIController(scope.make(CurrentOrganisation)));
app.make(Router).prefix("/api").middleware("api").group(() => {
  Route.middleware("auth", "organisation").prefix("/organisations/{organisation}").where({ organisation: "[0-9]+" }).group(() => {
    Route.get("/whoami", [WhoAmIController, "show"]);
  });
});

async function world() {
  const mensah = await OrganisationFactory.new().create({ name: "Mensah & Sons Trading" });
  const bakery = await OrganisationFactory.new().create({ name: "Esi's Bakery" });
  const ama = await UserFactory.new().create({ name: "Ama" });
  const kofi = await UserFactory.new().create({ name: "Kofi" });

  await mensah.related("members").attach(ama, { role: "owner" });
  await mensah.related("members").attach(kofi, { role: "viewer" });
  await bakery.related("members").attach(ama, { role: "accountant" });

  return { mensah, bakery, ama, kofi };
}

async function signIn(email: string) {
  (await client.postJson("/api/login", { email, password: "password" })).assertOk();
}

test("a member: their organisation and their role in it", async () => {
  const { mensah, bakery, ama } = await world();

  await signIn(ama.email);

  (await client.getJson(`/api/organisations/${mensah.id}/whoami`)).assertOk().assertExactJson({ organisation: mensah.id, role: "owner" });
  (await client.getJson(`/api/organisations/${bakery.id}/whoami`)).assertOk().assertExactJson({ organisation: bakery.id, role: "accountant" });
});

test("a signed-in user who isn't a member: 404, as for an organisation that isn't there", async () => {
  const { bakery, kofi } = await world();

  await signIn(kofi.email);

  const stranger = await client.getJson(`/api/organisations/${bakery.id}/whoami`);
  const absent = await client.getJson(`/api/organisations/${bakery.id + 1000}/whoami`);

  stranger.assertNotFound();
  absent.assertNotFound();
  assert.deepEqual(stranger.json(), absent.json());
});

test("not signed in: 401, before the organisation's looked at", async () => {
  const { mensah } = await world();

  (await client.getJson(`/api/organisations/${mensah.id}/whoami`)).assertUnauthorised();
});

test("an id that isn't a number is no route", async () => {
  const { ama } = await world();

  await signIn(ama.email);

  (await client.getJson("/api/organisations/mensah/whoami")).assertNotFound();
  (await client.getJson("/api/organisations/1.5/whoami")).assertNotFound();
});

test("a membership has an id of its own, and a user is in an organisation once", async () => {
  const { mensah, ama } = await world();
  const membership = await Membership.of(ama, mensah.id);

  assert.ok(membership && membership.id > 0);
  await assert.rejects(mensah.related("members").attach(ama, { role: "admin" }), /ER_DUP_ENTRY|Duplicate/);
});

test("through the organisation's relations a record of another's isn't found: 404", async () => {
  const { mensah, bakery, ama } = await world();
  const here = new CurrentOrganisation().set(mensah, (await Membership.of(ama, mensah.id))!);
  const elsewhere = (await Membership.of(ama, bakery.id))!;

  assert.equal((await here.organisation.related("memberships").where("user_id", ama.id).firstOrFail()).role, "owner");
  await assert.rejects(here.organisation.related("memberships").where("id", elsewhere.id).firstOrFail(), ModelNotFoundError);
});

test("a request with no organisation set is an error that says so", () => {
  assert.throws(() => new CurrentOrganisation().organisation, /`organisation` middleware/);
});
