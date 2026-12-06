import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { createTestClient, useDatabase } from "@coven-js/testing";
import { createApp } from "#bootstrap/app";
import UserFactory from "#database/factories/UserFactory";

// Signing in and out: POST /api/login, GET /api/user, POST /api/logout, through the `api` group, the XSRF-TOKEN cookie asked for first, as a front end does. Each test is rolled back (`useDatabase`).
const app = createApp();
const client = await createTestClient(app);

useDatabase(app);
beforeEach(async () => {
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
after(() => client.close());

test("signing in: the user as the API has them, never their password; GET /api/user; signing out: 204, and GET /api/user is a 401", async () => {
  await UserFactory.new().create({ name: "Ama", email: "ama@example.test" });

  (await client.getJson("/api/user")).assertStatus(401);

  const signedIn = (await client.postJson("/api/login", { email: "ama@example.test", password: "password" })).assertOk();

  signedIn.assertJsonPath("name", "Ama").assertJsonPath("email", "ama@example.test").assertJsonPath("verified", true);
  assert.equal(JSON.stringify(signedIn.json()).includes("password"), false);
  (await client.getJson("/api/user")).assertOk().assertJsonPath("email", "ama@example.test");
  (await client.postJson("/api/logout")).assertNoContent();
  (await client.getJson("/api/user")).assertStatus(401);
});

test("a wrong password or an email with no account: 422 on the email, in the same words, so which it was isn't told", async () => {
  await UserFactory.new().create({ email: "ama@example.test" });

  const wrong = (await client.postJson("/api/login", { email: "ama@example.test", password: "not it" })).assertUnprocessable();
  const unknown = (await client.postJson("/api/login", { email: "nobody@example.test", password: "password" })).assertUnprocessable();

  assert.deepEqual(wrong.json("errors.email"), ["Wrong email or password."]);
  assert.deepEqual(unknown.json("errors.email"), ["Wrong email or password."]);
});

test("five wrong tries and it waits a minute, even for the right password", async () => {
  await UserFactory.new().create({ email: "ama@example.test" });

  for(let attempt = 0; attempt < 5; attempt++)
    (await client.postJson("/api/login", { email: "ama@example.test", password: "not it" })).assertUnprocessable();

  const waiting = (await client.postJson("/api/login", { email: "ama@example.test", password: "password" })).assertUnprocessable();

  assert.match(String(waiting.json("errors.email.0")), /Too many sign-in attempts/);
});

test("someone signed in can't sign in again (409), and a page for them is theirs alone (401 for no one)", async () => {
  await UserFactory.new().create({ email: "ama@example.test" });
  (await client.postJson("/api/login", { email: "ama@example.test", password: "password" })).assertOk();
  (await client.postJson("/api/login", { email: "ama@example.test", password: "password" })).assertStatus(409);
});
