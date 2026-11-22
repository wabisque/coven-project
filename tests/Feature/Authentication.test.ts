import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { Auth, DB, Hash, Router } from "@hex-js/hex";
import { createTestClient, useDatabase } from "@hex-js/testing";
import { createApp } from "#bootstrap/app";
import UserFactory from "#database/factories/UserFactory";

// Signing in with Ledger's users (H20), through the `api` group, on routes made for these tests — the API's
// own come with step 5: the user found by their email, their password checked against its hash; signed in for
// the requests after; a session signed out once the password changes. Each test rolled back.
const app = createApp();

app.make(Router).prefix("/test").middleware("api").group((router) => {
  router.post("/sign-in", async (request) => {
    const signedIn = await Auth.attempt({ email: request.string("email"), password: request.string("password") });

    return { signedIn };
  });
  router.get("/me", async (request) => ({ email: (await request.user())?.email ?? null })).middleware("auth");
});

const client = await createTestClient(app);

useDatabase(app);
beforeEach(async () => {
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
after(() => client.close());

test("signing in: a wrong password refused, the right one signs in", async () => {
  await UserFactory.new().create({ email: "ama@mensah.test" });

  (await client.postJson("/test/sign-in", { email: "ama@mensah.test", password: "wrong" })).assertJson({ signedIn: false });
  (await client.getJson("/test/me")).assertUnauthorized().assertExactJson({ message: "Unauthenticated." });

  (await client.postJson("/test/sign-in", { email: "ama@mensah.test", password: "password" })).assertJson({ signedIn: true });
  (await client.getJson("/test/me")).assertOk().assertJson({ email: "ama@mensah.test" });
});

test("a password changed since: the session signed out", async () => {
  const ama = await UserFactory.new().create({ email: "ama@mensah.test" });

  await client.postJson("/test/sign-in", { email: "ama@mensah.test", password: "password" });
  await ama.update({ password: await Hash.make("a new one") });

  (await client.getJson("/test/me")).assertUnauthorized();
});

test("the sessions table knows whose session it is", async () => {
  const ama = await UserFactory.new().create({ email: "ama@mensah.test" });

  await client.postJson("/test/sign-in", { email: "ama@mensah.test", password: "password" });

  const row = await DB.table("sessions").where("id", client.cookies().ledger_session ?? "").first();

  assert.equal(row?.user_id, ama.id);
});
