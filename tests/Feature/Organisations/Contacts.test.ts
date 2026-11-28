import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { createTestClient, useDatabase } from "@hex-js/testing";
import Contact from "#app/Models/Contact";
import Organisation from "#app/Models/Organisation";
import type User from "#app/Models/User";
import StarterBooks from "#app/Support/StarterBooks";
import { createApp } from "#bootstrap/app";
import OrganisationFactory from "#database/factories/OrganisationFactory";
import UserFactory from "#database/factories/UserFactory";

// An organisation's contacts (K1): GET, POST /api/organisations/{organisation}/contacts, PATCH, DELETE
// …/contacts/{contact}, POST …/archive and …/restore. Everyone in it reads; those who record change; another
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

const VIEWER = "Viewers can't change the books. The owner or an admin can give you another role.";
const kente = { name: "Kente Co", kind: "customer", email: "kente@co.test", phone: "030 100 0000", address: "Accra", tin: "C0001112223", terms: 30, notes: "" };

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

const path = (organisation: Organisation, rest = "") => `/api/organisations/${organisation.id}/contacts${rest}`;
const contact = (organisation: Organisation, name: string) => Contact.where("organisation_id", organisation.id).where("name", name).firstOrFail();

test("the contacts, by name, in the organisation's currency: the sample's seven for Mensah's, none for a new one — a viewer reads too", async () => {
  const { mensah, bakery, people } = await world();

  await signIn(people.Efua);

  const response = await client.getJson(path(mensah));

  response.assertOk().assertJsonPath("currency", "GHS");
  assert.deepEqual((response.json("contacts") as { name: string }[]).map((one) => one.name), ["Accra Wholesale", "Adom Traders", "Harbor Studio", "Kumasi Traders", "Tamale Stores", "Tema Supplies", "Volta Packaging"]);
  response.assertJsonPath("contacts.1.kind", "both").assertJsonPath("contacts.0.owes", 0).assertJsonPath("contacts.0.owed", 0).assertJsonPath("contacts.0.has_lines", false).assertJsonPath("contacts.0.terms", 30);

  await signIn(people.Esi);
  (await client.getJson(path(bakery))).assertOk().assertJsonPath("contacts", []);
});

test("not signed in: 401; not in it: 404 — to read and to change", async () => {
  const { mensah, people } = await world();

  (await client.getJson(path(mensah))).assertUnauthorised();
  await signIn(people.Esi);
  (await client.getJson(path(mensah))).assertNotFound();
  (await client.postJson(path(mensah), kente)).assertNotFound();
  assert.equal(await Contact.where("organisation_id", mensah.id).where("name", "Kente Co").exists(), false);
});

test("adding one: the owner, an admin, an accountant: 201, as kept — trimmed, the TIN in capitals, the optional ones empty", async () => {
  const { mensah, people } = await world();

  for(const [person, name] of [[people.Ama, "Kente Co"], [people.Kofi, "Kente 2"], [people.Abena, "Kente 3"]] as const) {
    await signIn(person);
    (await client.postJson(path(mensah), { ...kente, name: `  ${name} `, tin: " c0001112223 " }))
      .assertCreated().assertJsonPath("name", name).assertJsonPath("tin", "C0001112223").assertJsonPath("archived", false).assertJsonPath("has_lines", false);
  }

  (await client.postJson(path(mensah), { name: "Bare", kind: "supplier", terms: 0 }))
    .assertCreated().assertJsonPath("email", "").assertJsonPath("phone", "").assertJsonPath("address", "").assertJsonPath("tin", "").assertJsonPath("notes", "");
});

test("…a viewer: 403 in the stub's words, before what's wrong with their input is said", async () => {
  const { mensah, people } = await world();

  await signIn(people.Efua);
  (await client.postJson(path(mensah), kente)).assertForbidden().assertJsonPath("message", VIEWER);
  (await client.postJson(path(mensah), { name: "" })).assertForbidden();
});

test("no name or one taken, a kind that isn't one, an email that isn't, a TIN of other characters, terms that aren't 0 to 365 days: 422 on each, in the stub's words", async () => {
  const { mensah, people } = await world();

  await signIn(people.Ama);

  const refused = async (change: object, errors: Record<string, string>) =>
    (await client.postJson(path(mensah), { ...kente, ...change })).assertUnprocessable().assertJsonValidationErrors(errors);

  await refused({ name: "  " }, { name: "Enter the contact's name." });
  await refused({ name: "accra wholesale" }, { name: "There's already a contact called Accra Wholesale." });
  await refused({ kind: "friend" }, { kind: "Choose customer, supplier or both." });
  await refused({ email: "nope" }, { email: "Enter an email like name@company.com." });
  await refused({ tin: "C 123" }, { tin: "Enter the TIN as on their tax documents, e.g. C0001234567 or GHA-123456789-0." });
  await refused({ terms: 366 }, { terms: "Enter a whole number of days, from 0 to 365." });
  await refused({ terms: -1 }, { terms: "Enter a whole number of days, from 0 to 365." });
  await refused({ terms: 1.5 }, { terms: "Enter a whole number of days, from 0 to 365." });
  (await client.postJson(path(mensah), { ...kente, terms: 365, email: "" })).assertCreated();
});

test("changing one: its own name is no clash; a viewer: 403", async () => {
  const { mensah, people } = await world();
  const adom = await contact(mensah, "Adom Traders");

  await signIn(people.Abena);
  (await client.patchJson(path(mensah, `/${adom.id}`), { ...kente, name: "Adom Traders", kind: "both", notes: "Good payer." })).assertOk().assertJsonPath("notes", "Good payer.");
  (await client.patchJson(path(mensah, `/${adom.id}`), { ...kente, name: "Tema Supplies" }))
    .assertUnprocessable().assertJsonValidationErrors({ name: "There's already a contact called Tema Supplies." });

  await signIn(people.Efua);
  (await client.patchJson(path(mensah, `/${adom.id}`), kente)).assertForbidden().assertJsonPath("message", VIEWER);
});

test("a kind their lines rule out: a customer with lines on Payables can't become only a customer; one on Receivables, only a supplier", async () => {
  const { mensah, people } = await world();
  const adom = await contact(mensah, "Adom Traders");
  const original = Contact.prototype.sides;

  await signIn(people.Ama);

  try {
    Contact.prototype.sides = async () => new Set(["Payables"] as const);
    (await client.patchJson(path(mensah, `/${adom.id}`), { ...kente, name: "Adom Traders", kind: "customer" }))
      .assertUnprocessable().assertJsonValidationErrors({ kind: "They have lines on Payables, so they stay a supplier (or both)." });
    (await client.patchJson(path(mensah, `/${adom.id}`), { ...kente, name: "Adom Traders", kind: "supplier" })).assertOk();
    Contact.prototype.sides = async () => new Set(["Receivables"] as const);
    (await client.patchJson(path(mensah, `/${adom.id}`), { ...kente, name: "Adom Traders", kind: "supplier" }))
      .assertUnprocessable().assertJsonValidationErrors({ kind: "They have lines on Receivables, so they stay a customer (or both)." });
  } finally {
    Contact.prototype.sides = original;
  }
});

test("archiving and restoring; deleting one no line names; one that lines name can only be archived", async () => {
  const { mensah, people } = await world();
  const volta = await contact(mensah, "Volta Packaging");
  const tema = await contact(mensah, "Tema Supplies");
  const original = Contact.prototype.hasLines;

  await signIn(people.Kofi);
  (await client.postJson(path(mensah, `/${volta.id}/archive`))).assertOk().assertJsonPath("archived", true);
  (await client.postJson(path(mensah, `/${volta.id}/restore`))).assertOk().assertJsonPath("archived", false);
  (await client.deleteJson(path(mensah, `/${volta.id}`))).assertNoContent();
  assert.equal(await Contact.where("id", volta.id).exists(), false);

  Contact.prototype.hasLines = async () => true;

  try {
    (await client.deleteJson(path(mensah, `/${tema.id}`))).assertUnprocessable().assertJsonPath("message", "Lines name this contact, so they can only be archived.");
    (await client.postJson(path(mensah, `/${tema.id}/archive`))).assertOk();
  } finally {
    Contact.prototype.hasLines = original;
  }

  await signIn(people.Efua);
  (await client.postJson(path(mensah, `/${tema.id}/restore`))).assertForbidden().assertJsonPath("message", VIEWER);
  (await client.deleteJson(path(mensah, `/${tema.id}`))).assertForbidden();
});

test("another organisation's contacts are a 404 on each call, and untouched; each organisation's names are its own", async () => {
  const { mensah, bakery, people } = await world();

  await signIn(people.Esi);
  (await client.postJson(path(bakery), { ...kente, name: "Accra Wholesale" })).assertCreated();

  const theirs = await contact(bakery, "Accra Wholesale");

  await signIn(people.Ama);

  for(const response of [
    await client.patchJson(path(mensah, `/${theirs.id}`), { ...kente, name: "Taken" }),
    await client.postJson(path(mensah, `/${theirs.id}/archive`)),
    await client.postJson(path(mensah, `/${theirs.id}/restore`)),
    await client.deleteJson(path(mensah, `/${theirs.id}`)),
  ])
    response.assertNotFound();

  assert.deepEqual([(await Contact.findOrFail(theirs.id)).name, (await Contact.findOrFail(theirs.id)).archived], ["Accra Wholesale", false]);
});
