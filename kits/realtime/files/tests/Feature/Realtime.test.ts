import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { BroadcastManager } from "@coven-js/coven";
import { createTestClient, useDatabase } from "@coven-js/testing";
import { createApp } from "#bootstrap/app";
import UserFactory from "#database/factories/UserFactory";

// Listening for what the app pushes: a page asks `POST /api/broadcasting/auth` to listen to its own private channel, and is answered with what the WebSocket server can check — a user's
// channel is theirs alone, `private-user.7` for user 7. Each test is rolled back; broadcasts are kept in memory (`BROADCAST_CONNECTION=array` in .env.testing).
const app = createApp();
const client = await createTestClient(app);

useDatabase(app);
beforeEach(async () => {
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
after(() => client.close());

const sign = (channel: string, socket = "123.456") => client.postJson("/api/broadcasting/auth", { socket_id: socket, channel_name: channel });

test("a page asks to listen to its own private channel and is signed: an answer the WebSocket server can check; signed out, 401", async () => {
  const ama = await UserFactory.new().create({ email: "ama@example.test" });

  (await sign(`private-user.${ama.id}`)).assertStatus(401);
  (await client.postJson("/api/login", { email: "ama@example.test", password: "password" })).assertOk();

  const answer = (await sign(`private-user.${ama.id}`, "123.456")).assertOk().json("auth") as string;

  assert.match(answer, /^[^:]+:[0-9a-f]{64}$/);
  assert.equal(answer, app.make(BroadcastManager).signature("123.456", `private-user.${ama.id}`).toString());
});

test("…not another user's channel (403), not a channel that's no one's, not a public one; and what's malformed is a 422", async () => {
  const ama = await UserFactory.new().create({ email: "ama@example.test" });
  const kofi = await UserFactory.new().create({ email: "kofi@example.test" });

  await client.postJson("/api/login", { email: "ama@example.test", password: "password" });
  (await sign(`private-user.${kofi.id}`)).assertForbidden();
  (await sign("private-organisation.1")).assertForbidden();
  (await sign("user.1")).assertForbidden();
  (await client.postJson("/api/broadcasting/auth", { socket_id: "nope", channel_name: `private-user.${ama.id}` })).assertStatus(422);
});
