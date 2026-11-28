import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { createTestClient, useDatabase } from "@hex-js/testing";
import Account from "#app/Models/Account";
import Organisation from "#app/Models/Organisation";
import TaxRate from "#app/Models/TaxRate";
import type User from "#app/Models/User";
import StarterBooks from "#app/Support/StarterBooks";
import { createApp } from "#bootstrap/app";
import OrganisationFactory from "#database/factories/OrganisationFactory";
import UserFactory from "#database/factories/UserFactory";

// An organisation's tax rates (I3): GET, POST /api/organisations/{organisation}/tax-rates, PATCH, DELETE
// …/tax-rates/{taxRate}, POST …/archive and …/restore. Everyone in it reads; its owner and admins change; another
// organisation's ids are a 404 on each. Each test rolled back.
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

async function world() {
  const mensah = await OrganisationFactory.new().create({ name: "Mensah & Sons Trading" });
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
  await StarterBooks.start(mensah, { sample: true });
  await StarterBooks.start(bakery);

  return { mensah, bakery, people };
}

async function signIn(user: User) {
  if(signedInAs)
    (await client.postJson("/api/logout")).assertNoContent();

  signedInAs = user.id;
  (await client.postJson("/api/login", { email: user.email, password: "password" })).assertOk();
}

const path = (organisation: Organisation, rest = "") => `/api/organisations/${organisation.id}/tax-rates${rest}`;
const account = (organisation: Organisation, code: string) => Account.where("organisation_id", organisation.id).where("code", code).firstOrFail();
const rate = (organisation: Organisation, name: string) => TaxRate.where("organisation_id", organisation.id).where("name", name).firstOrFail();

test("the rates: the three every organisation starts with, VAT 20% the default on the VAT payable account — for anyone in it, a viewer too", async () => {
  const { mensah, people } = await world();

  await signIn(people.Efua);

  const response = await client.getJson(path(mensah));
  const rates = response.json("") as { name: string; rate: number; account_id: number | null; is_default: boolean; archived: boolean; used_on: number }[];
  const vat = await account(mensah, "2100");

  response.assertOk();
  assert.deepEqual(rates.map((one) => [one.name, one.rate, one.account_id, one.is_default, one.archived, one.used_on]), [
    ["VAT 20%", 2000, vat.id, true, false, 0],
    ["Zero-rated", 0, vat.id, false, false, 0],
    ["Exempt", 0, null, false, false, 0],
  ]);
});

test("not signed in: 401; not in it: 404 — to read and to change", async () => {
  const { mensah, people } = await world();

  (await client.getJson(path(mensah))).assertUnauthorised();
  await signIn(people.Esi);
  (await client.getJson(path(mensah))).assertNotFound();
  (await client.postJson(path(mensah), { name: "NHIL", rate: 250, account_id: null, is_default: false })).assertNotFound();
});

test("adding one: the owner or an admin: 201, trimmed; an accountant or a viewer: 403, before what's wrong is said", async () => {
  const { mensah, people } = await world();
  const vat = await account(mensah, "2100");

  await signIn(people.Kofi);
  (await client.postJson(path(mensah), { name: "  Tourism levy ", rate: 100, account_id: vat.id, is_default: false }))
    .assertCreated().assertJsonPath("name", "Tourism levy").assertJsonPath("rate", 100).assertJsonPath("is_default", false).assertJsonPath("archived", false).assertJsonPath("used_on", 0);

  for(const name of ["Abena", "Efua"] as const) {
    await signIn(people[name]);
    (await client.postJson(path(mensah), { name: "X", rate: 100, account_id: vat.id, is_default: false })).assertForbidden().assertJsonPath("message", NOT_ADMIN);
    (await client.postJson(path(mensah), { name: "" })).assertForbidden();
  }
});

test("a name missing or taken, a percentage that isn't 0 to 100, a rate above 0 with no Tax account, one that isn't a Tax account: 422 on each, in the stub's words", async () => {
  const { mensah, bakery, people } = await world();
  const vat = await account(mensah, "2100");
  const rent = await account(mensah, "6000");
  const theirs = await account(bakery, "2100");
  const good = { name: "Levy", rate: 250, account_id: vat.id, is_default: false };

  await signIn(people.Ama);

  const refused = async (change: object, errors: Record<string, string>) =>
    (await client.postJson(path(mensah), { ...good, ...change })).assertUnprocessable().assertJsonValidationErrors(errors);

  await refused({ name: " " }, { name: "Enter the rate's name." });
  await refused({ name: "vat 20%" }, { name: "There's already a rate called VAT 20%." });
  await refused({ rate: 10001 }, { rate: "Enter a percentage from 0 to 100, to at most two places." });
  await refused({ rate: -1 }, { rate: "Enter a percentage from 0 to 100, to at most two places." });
  await refused({ rate: 2.5 }, { rate: "Enter a percentage from 0 to 100, to at most two places." });
  await refused({ account_id: null }, { account_id: "Choose the Tax account its tax goes to." });
  await refused({ account_id: rent.id }, { account_id: "Choose one of your Tax accounts." });
  await refused({ account_id: theirs.id }, { account_id: "Choose one of your Tax accounts." });
  await refused({ account_id: 999999 }, { account_id: "Choose one of your Tax accounts." });
  (await client.postJson(path(mensah), { ...good, rate: 0, account_id: null })).assertCreated();
  await vat.update({ archived: true });
  await refused({ name: "Another" }, { account_id: "Choose one of your Tax accounts." });
});

test("making one the default makes it the only one, in the same save", async () => {
  const { mensah, people } = await world();
  const vat = await account(mensah, "2100");

  await signIn(people.Ama);
  (await client.postJson(path(mensah), { name: "Standard", rate: 1500, account_id: vat.id, is_default: true })).assertCreated().assertJsonPath("is_default", true);
  assert.deepEqual((await TaxRate.where("organisation_id", mensah.id).where("is_default", 1).get()).map((one) => one.name).all(), ["Standard"]);

  const zero = await rate(mensah, "Zero-rated");

  (await client.patchJson(path(mensah, `/${zero.id}`), { name: "Zero-rated", rate: 0, account_id: vat.id, is_default: true })).assertOk().assertJsonPath("is_default", true);
  assert.deepEqual((await TaxRate.where("organisation_id", mensah.id).where("is_default", 1).get()).map((one) => one.name).all(), ["Zero-rated"]);
});

test("changing one: its own name is no clash; the default can't be un-defaulted, nor an archived rate made the default", async () => {
  const { mensah, people } = await world();
  const vat = await account(mensah, "2100");
  const standard = await rate(mensah, "VAT 20%");
  const exempt = await rate(mensah, "Exempt");

  await signIn(people.Kofi);
  (await client.patchJson(path(mensah, `/${standard.id}`), { name: "VAT 20%", rate: 2000, account_id: vat.id, is_default: true })).assertOk();
  (await client.patchJson(path(mensah, `/${standard.id}`), { name: "VAT 20%", rate: 2000, account_id: vat.id, is_default: false }))
    .assertUnprocessable().assertJsonValidationErrors({ is_default: "There's always a default: make another rate the default instead." });
  (await client.postJson(path(mensah, `/${exempt.id}/archive`))).assertOk();
  (await client.patchJson(path(mensah, `/${exempt.id}`), { name: "Exempt", rate: 0, account_id: null, is_default: true }))
    .assertUnprocessable().assertJsonValidationErrors({ is_default: "Restore it before making it the default." });
  (await client.patchJson(path(mensah, `/${standard.id}`), { name: "Zero-rated", rate: 2000, account_id: vat.id, is_default: true }))
    .assertUnprocessable().assertJsonValidationErrors({ name: "There's already a rate called Zero-rated." });
});

test("a percentage is fixed once lines use it; its name and account aren't", async () => {
  const { mensah, people } = await world();
  const vat = await account(mensah, "2100");
  const standard = await rate(mensah, "VAT 20%");
  const original = TaxRate.prototype.usedOn;

  await signIn(people.Ama);
  TaxRate.prototype.usedOn = async () => 3;

  try {
    (await client.getJson(path(mensah))).assertJsonPath("0.used_on", 3);
    (await client.patchJson(path(mensah, `/${standard.id}`), { name: "VAT 20%", rate: 1500, account_id: vat.id, is_default: true }))
      .assertUnprocessable().assertJsonValidationErrors({ rate: "Lines on invoices or bills use it, so its percentage stays: add a new rate instead." });
    (await client.patchJson(path(mensah, `/${standard.id}`), { name: "Standard VAT", rate: 2000, account_id: vat.id, is_default: true })).assertOk().assertJsonPath("name", "Standard VAT");
    (await client.deleteJson(path(mensah, `/${(await rate(mensah, "Zero-rated")).id}`)))
      .assertUnprocessable().assertJsonPath("message", "Lines on invoices or bills use it, so it can only be archived.");
  } finally {
    TaxRate.prototype.usedOn = original;
  }
});

test("archiving and restoring; the default can be neither archived nor deleted; one nothing uses can be deleted", async () => {
  const { mensah, people } = await world();
  const standard = await rate(mensah, "VAT 20%");
  const zero = await rate(mensah, "Zero-rated");

  await signIn(people.Kofi);
  (await client.postJson(path(mensah, `/${standard.id}/archive`))).assertUnprocessable().assertJsonPath("message", "It's the default: make another rate the default first.");
  (await client.deleteJson(path(mensah, `/${standard.id}`))).assertUnprocessable().assertJsonPath("message", "It's the default: make another rate the default first.");
  (await client.postJson(path(mensah, `/${zero.id}/archive`))).assertOk().assertJsonPath("archived", true);
  (await client.postJson(path(mensah, `/${zero.id}/restore`))).assertOk().assertJsonPath("archived", false);
  (await client.deleteJson(path(mensah, `/${zero.id}`))).assertNoContent();
  assert.equal(await TaxRate.where("id", zero.id).exists(), false);

  await signIn(people.Abena);
  (await client.postJson(path(mensah, `/${standard.id}/archive`))).assertForbidden().assertJsonPath("message", NOT_ADMIN);
  (await client.deleteJson(path(mensah, `/${standard.id}`))).assertForbidden();
});

test("an account a rate names can't be deleted", async () => {
  const { mensah, people } = await world();
  const vat = await account(mensah, "2100");

  await signIn(people.Ama);
  (await client.deleteJson(`/api/organisations/${mensah.id}/accounts/${vat.id}`))
    .assertUnprocessable().assertJsonPath("message", "A tax rate uses this account, so it can't be deleted.");
  assert.equal(await Account.where("id", vat.id).exists(), true);
});

test("another organisation's rates are a 404 on each call, and untouched", async () => {
  const { mensah, bakery, people } = await world();
  const theirs = await rate(bakery, "Zero-rated");
  const vat = await account(mensah, "2100");

  await signIn(people.Ama);

  for(const response of [
    await client.patchJson(path(mensah, `/${theirs.id}`), { name: "Taken", rate: 0, account_id: vat.id, is_default: false }),
    await client.postJson(path(mensah, `/${theirs.id}/archive`)),
    await client.postJson(path(mensah, `/${theirs.id}/restore`)),
    await client.deleteJson(path(mensah, `/${theirs.id}`)),
  ])
    response.assertNotFound();

  assert.equal((await TaxRate.findOrFail(theirs.id)).name, "Zero-rated");
});

test("a new organisation starts with the three rates, and its default", async () => {
  const { people } = await world();

  await signIn(people.Ama);
  (await client.postJson("/api/organisations", { name: "Ama's Farm", currency: "GHS" })).assertCreated();

  const farm = await Organisation.where("name", "Ama's Farm").firstOrFail();

  assert.deepEqual((await TaxRate.where("organisation_id", farm.id).orderBy("id").get()).map((one) => [one.name, one.is_default]).all(), [["VAT 20%", true], ["Zero-rated", false], ["Exempt", false]]);
});
