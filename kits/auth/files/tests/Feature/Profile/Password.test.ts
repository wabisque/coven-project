import { after, beforeEach, test } from "node:test";
import { createTestClient, useDatabase } from "@coven-js/testing";
import { createApp } from "#bootstrap/app";
import UserFactory from "#database/factories/UserFactory";

// Changing the password: PUT /api/user/password, as Laravel Breeze's. Each test rolled back.
const app = createApp();
const client = await createTestClient(app);

useDatabase(app);
beforeEach(async () => {
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
after(() => client.close());

const change = { current_password: "password", password: "a longer one", password_confirmation: "a longer one" };

async function signedInAma() {
  await UserFactory.new().create({ email: "ama@example.test" });
  (await client.postJson("/api/login", { email: "ama@example.test", password: "password" })).assertOk();
}

test("only someone signed in", async () => {
  (await client.putJson("/api/user/password", change)).assertUnauthorised();
});

test("the current password, and a new one confirmed: 204; the new one signs in, the old one doesn't; this session carries on", async () => {
  await signedInAma();

  (await client.putJson("/api/user/password", change)).assertNoContent();
  (await client.getJson("/api/user")).assertOk().assertJsonPath("email", "ama@example.test");

  (await client.postJson("/api/logout")).assertNoContent();
  (await client.postJson("/api/login", { email: "ama@example.test", password: "password" })).assertUnprocessable();
  (await client.postJson("/api/login", { email: "ama@example.test", password: "a longer one" })).assertOk();
});

test("a session signed in elsewhere before is signed out", async () => {
  await signedInAma();

  const elsewhere = await createTestClient(app);

  try {
    await elsewhere.getJson("/api/csrf-cookie");
    (await elsewhere.postJson("/api/login", { email: "ama@example.test", password: "password" })).assertOk();
    (await client.putJson("/api/user/password", change)).assertNoContent();
    (await elsewhere.getJson("/api/user")).assertUnauthorised();
  } finally {
    await elsewhere.close();
  }
});

test("a current password that isn't theirs: 422 on it, saying so", async () => {
  await signedInAma();

  (await client.putJson("/api/user/password", { ...change, current_password: "nope" }))
    .assertUnprocessable().assertJsonValidationErrors({ current_password: "That isn't your current password." });
  (await client.postJson("/api/logout")).assertNoContent();
  (await client.postJson("/api/login", { email: "ama@example.test", password: "password" })).assertOk();
});

test("a new one too short, unconfirmed, the one they have, or missing the current: 422, in the stub's words", async () => {
  await signedInAma();

  (await client.putJson("/api/user/password", { ...change, password: "short", password_confirmation: "short" }))
    .assertUnprocessable().assertJsonValidationErrors({ password: "Use at least 8 characters." });
  (await client.putJson("/api/user/password", { ...change, password_confirmation: "different" }))
    .assertUnprocessable().assertJsonValidationErrors(["password"]);
  (await client.putJson("/api/user/password", { current_password: "password", password: "password", password_confirmation: "password" }))
    .assertUnprocessable().assertJsonValidationErrors({ password: "Choose a password you aren't using now." });
  (await client.putJson("/api/user/password", { password: "a longer one", password_confirmation: "a longer one" }))
    .assertUnprocessable().assertJsonValidationErrors({ current_password: "Enter your current password." });
});
