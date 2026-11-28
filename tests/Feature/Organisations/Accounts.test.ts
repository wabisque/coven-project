import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { createTestClient, useDatabase } from "@hex-js/testing";
import Account from "#app/Models/Account";
import Organisation from "#app/Models/Organisation";
import type User from "#app/Models/User";
import ChartTemplate from "#app/Support/ChartTemplate";
import { createApp } from "#bootstrap/app";
import OrganisationFactory from "#database/factories/OrganisationFactory";
import UserFactory from "#database/factories/UserFactory";

// An organisation's chart of accounts (G): GET, POST /api/organisations/{organisation}/accounts, PATCH, DELETE
// …/accounts/{account}, POST …/archive and …/restore, POST …/chart/review. Everyone in it reads; those who record
// change; another organisation's ids are a 404 on each. Each test rolled back.
const app = createApp();
const client = await createTestClient(app);

useDatabase(app);
beforeEach(async () => {
  signedInAs = null;
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
after(() => client.close());

let signedInAs: number | null = null;

const VIEWER = "Viewers can't change the books. The owner or an admin can give you another role.";
const dollars = { type: "asset", sub_type: "Cash and bank", name: "Dollar float", code: "1040", currency: "USD", description: "", cash_flow: null };
const rent = { type: "expense", sub_type: "Operating expenses", name: "Insurance", code: "6080", currency: "GHS", description: "Yearly", cash_flow: null };

// Mensah & Sons (the sample chart), whose owner Ama, admin Kofi, accountant Abena and viewer Efua are; Esi's Bakery
// (the template) with Esi.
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
  await ChartTemplate.start(mensah, { sample: true });
  await ChartTemplate.start(bakery);

  return { mensah, bakery, people };
}

async function signIn(user: User) {
  if(signedInAs)
    (await client.postJson("/api/logout")).assertNoContent();

  signedInAs = user.id;
  (await client.postJson("/api/login", { email: user.email, password: "password" })).assertOk();
}

const path = (organisation: Organisation, rest = "") => `/api/organisations/${organisation.id}${rest}`;
const named = (organisation: Organisation, name: string) => Account.where("organisation_id", organisation.id).where("name", name).firstOrFail();

test("the chart, for anyone in it, a viewer too: its currency, whether it's reviewed, every account in order", async () => {
  const { mensah, bakery, people } = await world();

  await signIn(people.Efua);

  const response = await client.getJson(path(mensah, "/accounts"));

  response.assertOk().assertJsonPath("currency", "GHS").assertJsonPath("reviewed", true);

  const accounts = response.json("accounts") as { code: string; name: string; type: string; system: boolean; archived: boolean; balance: number; has_entries: boolean }[];

  assert.equal(accounts.length, 29);
  assert.deepEqual(accounts.slice(0, 2).map((one) => [one.code, one.name, one.type]), [["1000", "Cash on hand", "asset"], ["1010", "GCB current account", "asset"]]);
  assert.deepEqual(accounts.filter((one) => one.system).map((one) => one.name), ["Accounts receivable", "Accounts payable", "Retained earnings", "Opening balance equity"]);
  assert.deepEqual(accounts.filter((one) => one.archived).map((one) => one.name), ["Delivery van (sold)"]);
  assert.ok(accounts.every((one) => one.balance === 0 && one.has_entries === false));
  response.assertJsonPath("accounts.3.currency", "USD");

  await signIn(people.Esi);
  (await client.getJson(path(bakery, "/accounts"))).assertOk().assertJsonPath("reviewed", false);
});

test("…the template: a new organisation's is 27 accounts without the sample's dollar account and van, in its currency", async () => {
  const { bakery, people } = await world();

  await signIn(people.Esi);

  const accounts = (await client.getJson(path(bakery, "/accounts"))).json("accounts") as { name: string; currency: string; archived: boolean }[];

  assert.equal(accounts.length, 27);
  assert.equal(accounts.some((one) => one.name == "Ecobank USD account" || one.archived), false);
  assert.ok(accounts.every((one) => one.currency == "GHS"));
});

test("not signed in: 401; not in it: 404 — to read and to change", async () => {
  const { mensah, people } = await world();

  (await client.getJson(path(mensah, "/accounts"))).assertUnauthorised();
  await signIn(people.Esi);
  (await client.getJson(path(mensah, "/accounts"))).assertNotFound();
  (await client.postJson(path(mensah, "/accounts"), rent)).assertNotFound();
  assert.equal(await Account.where("organisation_id", mensah.id).where("name", "Insurance").exists(), false);
});

test("adding one: the owner, an admin, an accountant: 201, as the chart keeps it — trimmed, an empty code none", async () => {
  const { mensah, people } = await world();

  for(const [person, name] of [[people.Ama, "Insurance"], [people.Kofi, "Insurance 2"], [people.Abena, "Insurance 3"]] as const) {
    await signIn(person);
    (await client.postJson(path(mensah, "/accounts"), { ...rent, name: `  ${name} `, code: name == "Insurance 3" ? "  " : `${6080 + name.length}` }))
      .assertCreated()
      .assertJsonPath("name", name)
      .assertJsonPath("sub_type", "Operating expenses")
      .assertJsonPath("system", false)
      .assertJsonPath("archived", false)
      .assertJsonPath("balance", 0);
  }

  assert.equal((await named(mensah, "Insurance 3")).code, null);
});

test("…a viewer: 403 in the stub's words, before what's wrong with their input is said", async () => {
  const { mensah, people } = await world();

  await signIn(people.Efua);
  (await client.postJson(path(mensah, "/accounts"), rent)).assertForbidden().assertJsonPath("message", VIEWER);
  (await client.postJson(path(mensah, "/accounts"), { name: "" })).assertForbidden();
});

test("a name or code in use, a sub-type of another type, a currency of its own for income, a currency not listed, a class for cash: 422 on each, in the stub's words", async () => {
  const { mensah, people } = await world();

  await signIn(people.Ama);

  const refused = async (change: object, errors: Record<string, string>) =>
    (await client.postJson(path(mensah, "/accounts"), { ...rent, ...change })).assertUnprocessable().assertJsonValidationErrors(errors);

  await refused({ name: "" }, { name: "Enter the account's name." });
  await refused({ name: "  RENT " }, { name: "There's already an account named Rent." });
  await refused({ code: "6000" }, { code: "6000 is already the code of Rent." });
  await refused({ sub_type: "Loans" }, { sub_type: "Choose one of the type's sub-types." });
  await refused({ currency: "USD" }, { currency: "Only asset and liability accounts can have their own currency." });
  await refused({ currency: "XXX" }, { currency: "Choose one of the currencies listed." });
  await refused({ cash_flow: "operating" }, { cash_flow: "Only a balance-sheet account that isn't cash or bank has a cash-flow class." });
  await refused({ type: "asset", sub_type: "Cash and bank", cash_flow: "investing" }, { cash_flow: "Only a balance-sheet account that isn't cash or bank has a cash-flow class." });
  (await client.postJson(path(mensah, "/accounts"), dollars)).assertCreated().assertJsonPath("currency", "USD");
});

test("a class of cash flow: kept when it isn't the sub-type's own, none when it is", async () => {
  const { mensah, people } = await world();

  await signIn(people.Ama);
  (await client.postJson(path(mensah, "/accounts"), { type: "asset", sub_type: "Other assets", name: "Deposit", code: "1900", currency: "GHS", description: "", cash_flow: "investing" }))
    .assertCreated().assertJsonPath("cash_flow", "investing");
  (await client.postJson(path(mensah, "/accounts"), { type: "asset", sub_type: "Other assets", name: "Prepaid", code: "1910", currency: "GHS", description: "", cash_flow: "operating" }))
    .assertCreated().assertJsonPath("cash_flow", null);
});

test("changing one: its name, code and the rest; its own name and code are no clash; a viewer: 403", async () => {
  const { mensah, people } = await world();
  const rented = await named(mensah, "Rent");

  await signIn(people.Abena);
  (await client.patchJson(path(mensah, `/accounts/${rented.id}`), { ...rent, name: "Rent", code: "6000", description: "Shop" }))
    .assertOk().assertJsonPath("description", "Shop");
  (await client.patchJson(path(mensah, `/accounts/${rented.id}`), { ...rent, name: "Premises", code: "6001" }))
    .assertOk().assertJsonPath("name", "Premises");
  (await client.patchJson(path(mensah, `/accounts/${rented.id}`), { ...rent, name: "Utilities", code: "6001" }))
    .assertUnprocessable().assertJsonValidationErrors({ name: "There's already an account named Utilities." });

  await signIn(people.Efua);
  (await client.patchJson(path(mensah, `/accounts/${rented.id}`), rent)).assertForbidden().assertJsonPath("message", VIEWER);
});

test("an account with entries has its type, sub-type and currency fixed (G4); its name is free", async () => {
  const { mensah, people } = await world();
  const sales = await named(mensah, "Sales");
  const original = Account.prototype.hasEntries;

  await signIn(people.Ama);
  Account.prototype.hasEntries = async () => true;

  try {
    const input = { type: "income", sub_type: "Operating income", name: "Takings", code: "4000", currency: "GHS", description: "", cash_flow: null };

    (await client.patchJson(path(mensah, `/accounts/${sales.id}`), input)).assertOk().assertJsonPath("name", "Takings").assertJsonPath("has_entries", true);
    (await client.patchJson(path(mensah, `/accounts/${sales.id}`), { ...input, sub_type: "Other income" }))
      .assertUnprocessable().assertJsonPath("message", "This account has entries, so its type, sub-type and currency can't change.");
    (await client.deleteJson(path(mensah, `/accounts/${sales.id}`)))
      .assertUnprocessable().assertJsonPath("message", "This account has entries, so it can only be archived.");
    (await client.postJson(path(mensah, `/accounts/${sales.id}/archive`))).assertOk().assertJsonPath("archived", true);
  } finally {
    Account.prototype.hasEntries = original;
  }
});

test("archiving and restoring one; Ledger's own accounts can be renamed but neither archived nor deleted", async () => {
  const { mensah, people } = await world();
  const rented = await named(mensah, "Rent");
  const receivable = await named(mensah, "Accounts receivable");

  await signIn(people.Kofi);
  (await client.postJson(path(mensah, `/accounts/${rented.id}/archive`))).assertOk().assertJsonPath("archived", true);
  assert.equal((await Account.findOrFail(rented.id)).archived, true);
  (await client.postJson(path(mensah, `/accounts/${rented.id}/restore`))).assertOk().assertJsonPath("archived", false);
  (await client.postJson(path(mensah, `/accounts/${receivable.id}/archive`)))
    .assertUnprocessable().assertJsonPath("message", "Ledger uses this account itself, so it can't be archived.");
  (await client.deleteJson(path(mensah, `/accounts/${receivable.id}`)))
    .assertUnprocessable().assertJsonPath("message", "Ledger uses this account itself, so it can't be deleted.");
  (await client.patchJson(path(mensah, `/accounts/${receivable.id}`), { type: "asset", sub_type: "Receivables", name: "Debtors", code: "1100", currency: "GHS", description: "", cash_flow: null }))
    .assertOk().assertJsonPath("name", "Debtors").assertJsonPath("system", true);

  await signIn(people.Efua);
  (await client.postJson(path(mensah, `/accounts/${rented.id}/archive`))).assertForbidden().assertJsonPath("message", VIEWER);
  (await client.deleteJson(path(mensah, `/accounts/${rented.id}`))).assertForbidden();
});

test("deleting one with no entries: 204, for good", async () => {
  const { mensah, people } = await world();
  const rented = await named(mensah, "Rent");

  await signIn(people.Ama);
  (await client.deleteJson(path(mensah, `/accounts/${rented.id}`))).assertNoContent();
  assert.equal(await Account.where("id", rented.id).exists(), false);
});

test("the chart's review: ticked off by those who record; a viewer: 403", async () => {
  const { bakery, people } = await world();

  await signIn(people.Esi);
  (await client.postJson(path(bakery, "/chart/review"))).assertNoContent();
  (await client.getJson(path(bakery, "/accounts"))).assertJsonPath("reviewed", true);
});

test("…and for a viewer", async () => {
  const { mensah, people } = await world();

  await Organisation.where("id", mensah.id).update({ chart_reviewed_at: null });
  await signIn(people.Efua);
  (await client.postJson(path(mensah, "/chart/review"))).assertForbidden();
  assert.equal((await Organisation.findOrFail(mensah.id)).chart_reviewed_at, null);
});

test("another organisation's accounts are a 404 on each call, and untouched", async () => {
  const { mensah, bakery, people } = await world();
  const theirs = await named(bakery, "Rent");

  await signIn(people.Ama);

  for(const response of [
    await client.patchJson(path(mensah, `/accounts/${theirs.id}`), rent),
    await client.postJson(path(mensah, `/accounts/${theirs.id}/archive`)),
    await client.postJson(path(mensah, `/accounts/${theirs.id}/restore`)),
    await client.deleteJson(path(mensah, `/accounts/${theirs.id}`)),
  ])
    response.assertNotFound();

  const kept = await Account.findOrFail(theirs.id);

  assert.deepEqual([kept.name, kept.archived], ["Rent", false]);
});

test("a new organisation's chart: starting one through the API gives it the template; so does registering", async () => {
  const { people } = await world();

  await signIn(people.Ama);

  const made = await client.postJson("/api/organisations", { name: "Ama's Farm", currency: "USD" });

  made.assertCreated();

  const farm = await Organisation.where("name", "Ama's Farm").firstOrFail();

  (await client.getJson(path(farm, "/accounts"))).assertOk().assertJsonPath("reviewed", false).assertJsonPath("currency", "USD").assertJsonPath("accounts.0.currency", "USD");
  assert.equal(await Account.where("organisation_id", farm.id).count(), 27);

  (await client.postJson("/api/logout")).assertNoContent();
  signedInAs = null;
  await client.getJson("/api/csrf-cookie");
  (await client.postJson("/api/register", { name: "Zed", email: "zed@example.com", organisation: "Zed's Shop", currency: "GHS", password: "longenough", password_confirmation: "longenough", terms: true })).assertCreated();

  const shop = await Organisation.where("name", "Zed's Shop").firstOrFail();

  assert.equal(await Account.where("organisation_id", shop.id).count(), 27);
});
