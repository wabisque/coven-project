import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { createTestClient, useDatabase } from "@hex-js/testing";
import Organisation from "#app/Models/Organisation";
import type User from "#app/Models/User";
import { createApp } from "#bootstrap/app";
import OrganisationFactory from "#database/factories/OrganisationFactory";
import UserFactory from "#database/factories/UserFactory";

// An organisation's settings (S14, I9, D5): GET and PATCH /api/organisations/{organisation}/settings, for its owner
// and admins; another organisation's id is a 404. Each test rolled back.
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
const settings = {
  name: "Mensah & Sons Trading",
  currency: "GHS",
  fiscal_year_start: 1,
  address: "14 Liberation Road, Accra",
  phone: "030 200 0000",
  email: "accounts@mensah.test",
  tin: "C0001234567",
  vat_number: "V0012345678",
};

async function world() {
  const mensah = await OrganisationFactory.new().create({ name: "Mensah & Sons Trading", address: "14 Liberation Road, Accra", tin: "C0001234567" });
  const bakery = await OrganisationFactory.new().create({ name: "Esi's Bakery" });
  const person = (name: string, organisation: Organisation) =>
    UserFactory.new().create({ name, email: `${name.toLowerCase()}@mensah.test`, current_organisation_id: organisation.id });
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

const path = (organisation: Organisation) => `/api/organisations/${organisation.id}/settings`;

test("the settings, for the owner and an admin: its name, currency, fiscal year, what heads its invoices", async () => {
  const { mensah, people } = await world();

  for(const person of [people.Ama, people.Kofi]) {
    await signIn(person);
    (await client.getJson(path(mensah)))
      .assertOk()
      .assertJsonPath("name", "Mensah & Sons Trading")
      .assertJsonPath("currency", "GHS")
      .assertJsonPath("fiscal_year_start", 1)
      .assertJsonPath("address", "14 Liberation Road, Accra")
      .assertJsonPath("phone", "")
      .assertJsonPath("tin", "C0001234567")
      .assertJsonPath("has_transactions", false);
  }
});

test("…an accountant, a viewer: 403 in the stub's words, on reading and saving alike; a stranger: 404; no one: 401", async () => {
  const { mensah, people } = await world();

  (await client.getJson(path(mensah))).assertUnauthorised();

  for(const name of ["Abena", "Efua"] as const) {
    await signIn(people[name]);
    (await client.getJson(path(mensah))).assertForbidden().assertJsonPath("message", NOT_ADMIN);
    (await client.patchJson(path(mensah), settings)).assertForbidden().assertJsonPath("message", NOT_ADMIN);
    // Not told what's wrong with their input.
    (await client.patchJson(path(mensah), { name: "" })).assertForbidden();
  }

  await signIn(people.Esi);
  (await client.getJson(path(mensah))).assertNotFound();
  (await client.patchJson(path(mensah), settings)).assertNotFound();
  assert.equal((await Organisation.findOrFail(mensah.id)).phone, "");
});

test("saving: all of it at once, trimmed, the tax numbers in capitals; answered with the settings as they now are", async () => {
  const { mensah, people } = await world();

  await signIn(people.Kofi);
  (await client.patchJson(path(mensah), {
    ...settings,
    name: " Mensah & Sons Ltd ",
    fiscal_year_start: 7,
    address: " Ring Road, Accra ",
    tin: " c0001234567 ",
    vat_number: " gha-123456789-0 ",
  }))
    .assertOk()
    .assertJsonPath("name", "Mensah & Sons Ltd")
    .assertJsonPath("fiscal_year_start", 7)
    .assertJsonPath("address", "Ring Road, Accra")
    .assertJsonPath("tin", "C0001234567")
    .assertJsonPath("vat_number", "GHA-123456789-0");

  const kept = await Organisation.findOrFail(mensah.id);

  assert.deepEqual([kept.name, kept.fiscal_year_start, kept.phone, kept.email], ["Mensah & Sons Ltd", 7, "030 200 0000", "accounts@mensah.test"]);
});

test("…any of the invoice details may be empty or left out", async () => {
  const { mensah, people } = await world();

  await signIn(people.Ama);
  (await client.patchJson(path(mensah), { name: "Mensah & Sons Trading", currency: "GHS", fiscal_year_start: 1, address: "", phone: null, email: "", tin: "", vat_number: "" }))
    .assertOk()
    .assertJsonPath("address", "")
    .assertJsonPath("phone", "")
    .assertJsonPath("email", "")
    .assertJsonPath("tin", "");
});

test("a name missing, a currency not listed, no month, an email that isn't, a TIN or VAT number with other characters: 422 on each, in the stub's words", async () => {
  const { mensah, people } = await world();

  await signIn(people.Ama);

  const refused = async (change: object, errors: Record<string, string>) =>
    (await client.patchJson(path(mensah), { ...settings, ...change })).assertUnprocessable().assertJsonValidationErrors(errors);

  await refused({ name: "  " }, { name: "Enter the organisation's name." });
  await refused({ currency: "XXX" }, { currency: "Choose one of the currencies listed." });
  await refused({ fiscal_year_start: 13 }, { fiscal_year_start: "Choose a month." });
  await refused({ fiscal_year_start: 0 }, { fiscal_year_start: "Choose a month." });
  await refused({ fiscal_year_start: null }, { fiscal_year_start: "Choose a month." });
  await refused({ email: "nope" }, { email: "Enter an email like name@company.com." });
  await refused({ tin: "C 123" }, { tin: "Enter the TIN as on your tax documents, e.g. C0001234567 or GHA-123456789-0." });
  await refused({ vat_number: "V/123" }, { vat_number: "Enter the VAT registration number as GRA gave it: letters, digits and hyphens." });
  assert.equal((await Organisation.findOrFail(mensah.id)).tin, "C0001234567");
});

test("the base currency: changed freely while nothing's recorded; refused on `currency` once there are transactions (D5)", async () => {
  const { mensah, people } = await world();

  await signIn(people.Ama);
  (await client.patchJson(path(mensah), { ...settings, currency: "USD" })).assertOk().assertJsonPath("currency", "USD");

  // The books will say so through hasTransactions(); until they exist, a stand-in does.
  const original = Organisation.prototype.hasTransactions;

  Organisation.prototype.hasTransactions = async () => true;

  try {
    (await client.getJson(path(mensah))).assertOk().assertJsonPath("has_transactions", true);
    (await client.patchJson(path(mensah), { ...settings, currency: "EUR" }))
      .assertUnprocessable()
      .assertJsonValidationErrors({ currency: "The base currency can't change now that the organisation has transactions." });
    assert.equal((await Organisation.findOrFail(mensah.id)).currency, "USD");
    // The same currency, with other settings changed, is no change of it.
    (await client.patchJson(path(mensah), { ...settings, currency: "USD", fiscal_year_start: 4 })).assertOk().assertJsonPath("fiscal_year_start", 4);
  } finally {
    Organisation.prototype.hasTransactions = original;
  }
});

test("another organisation's settings are never the one in the path's: Esi's is untouched", async () => {
  const { bakery, people } = await world();

  await signIn(people.Ama);
  (await client.patchJson(`/api/organisations/${bakery.id}/settings`, { ...settings, name: "Taken over" })).assertNotFound();
  assert.equal((await Organisation.findOrFail(bakery.id)).name, "Esi's Bakery");
});
