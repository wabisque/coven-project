import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { DB, Hash } from "@hex-js/hex";
import { createTestClient, useDatabase } from "@hex-js/testing";
import { createApp } from "#bootstrap/app";
import OrganisationFactory from "#database/factories/OrganisationFactory";
import UserFactory from "#database/factories/UserFactory";

// Signing in and out (A8, H20, H23): POST /api/login, GET /api/user, POST /api/logout, through the `api` group,
// the XSRF-TOKEN cookie asked for first, as Ledger does. Each test rolled back.
const app = createApp();
const client = await createTestClient(app);

useDatabase(app);
beforeEach(async () => {
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
after(() => client.close());

// Ama, the owner of Mensah & Sons Trading and an accountant at Adjoa's Bakery, working in the first.
async function ama() {
  const mensah = await OrganisationFactory.new().create({ name: "Mensah & Sons Trading", currency: "GHS" });
  const bakery = await OrganisationFactory.new().create({ name: "Adjoa's Bakery", currency: "NGN" });
  const user = await UserFactory.new().create({ name: "Ama", email: "ama@mensah.test", current_organisation_id: mensah.id });

  await mensah.related("members").attach(user, { role: "owner" });
  await bakery.related("members").attach(user, { role: "accountant" });

  return { user, mensah, bakery };
}

test("signing in: the user as the API has them — their organisations by name, with their role in each", async () => {
  const { user, mensah, bakery } = await ama();

  (await client.postJson("/api/login", { email: "ama@mensah.test", password: "password" }))
    .assertOk()
    .assertExactJson({
      id: user.id,
      name: "Ama",
      email: "ama@mensah.test",
      verified: true,
      pending_email: null,
      current_organisation_id: mensah.id,
      organisations: [
        { id: bakery.id, name: "Adjoa's Bakery", currency: "NGN", role: "accountant" },
        { id: mensah.id, name: "Mensah & Sons Trading", currency: "GHS", role: "owner" },
      ],
    });

  (await client.getJson("/api/user")).assertOk().assertJsonPath("email", "ama@mensah.test").assertJsonCount(2, "organisations");
});

test("a wrong password, or an email no one has: 422 on the email, the same words", async () => {
  await ama();

  (await client.postJson("/api/login", { email: "ama@mensah.test", password: "wrong" }))
    .assertUnprocessable()
    .assertExactJson({ message: "Wrong email or password.", errors: { email: ["Wrong email or password."] } });
  (await client.postJson("/api/login", { email: "nobody@ledger.test", password: "password" }))
    .assertUnprocessable()
    .assertJsonPath("errors.email.0", "Wrong email or password.");
  (await client.getJson("/api/user")).assertUnauthorised();
});

test("five wrong tries for an email: the sixth waits, even with the right password", async () => {
  await ama();

  for(let attempt = 0; attempt < 5; attempt++)
    await client.postJson("/api/login", { email: "ama@mensah.test", password: "wrong" });

  const waiting = await client.postJson("/api/login", { email: "ama@mensah.test", password: "password" });

  waiting.assertUnprocessable();
  assert.match(String(waiting.json("errors.email.0")), /^Too many sign-in attempts\. Try again in \d+ seconds\.$/);
});

test("a right one after wrong ones: the count starts again", async () => {
  await ama();

  for(let attempt = 0; attempt < 4; attempt++)
    await client.postJson("/api/login", { email: "ama@mensah.test", password: "wrong" });

  (await client.postJson("/api/login", { email: "ama@mensah.test", password: "password" })).assertOk();
  await client.postJson("/api/logout");
  await client.getJson("/api/csrf-cookie");

  for(let attempt = 0; attempt < 4; attempt++)
    await client.postJson("/api/login", { email: "ama@mensah.test", password: "wrong" });

  (await client.postJson("/api/login", { email: "ama@mensah.test", password: "password" })).assertOk();
});

test("signed in already: signing in again is 409", async () => {
  await ama();
  await client.postJson("/api/login", { email: "ama@mensah.test", password: "password" });

  (await client.postJson("/api/login", { email: "ama@mensah.test", password: "password" }))
    .assertStatus(409)
    .assertExactJson({ message: "You're already signed in." });
});

test("signing out: 204, then no one's signed in", async () => {
  await ama();
  await client.postJson("/api/login", { email: "ama@mensah.test", password: "password" });

  (await client.postJson("/api/logout")).assertNoContent();
  (await client.getJson("/api/user")).assertUnauthorised().assertExactJson({ message: "Unauthenticated." });
});

test("a password changed since signing in: the session signed out", async () => {
  const { user } = await ama();

  await client.postJson("/api/login", { email: "ama@mensah.test", password: "password" });
  await user.update({ password: await Hash.make("a new one") });

  (await client.getJson("/api/user")).assertUnauthorised();
});

test("the sessions table knows whose session it is", async () => {
  const { user } = await ama();

  await client.postJson("/api/login", { email: "ama@mensah.test", password: "password" });

  const row = await DB.table("sessions").where("id", client.cookies().ledger_session ?? "").first();

  assert.equal(row?.user_id, user.id);
});
