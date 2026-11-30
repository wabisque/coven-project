import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createTestClient, useDatabase } from "@coven-js/testing";
import { createApp } from "#bootstrap/app";

// The `api` group's session and CSRF protection: GET /api/csrf-cookie sets the XSRF-TOKEN cookie; what isn't there is a JSON 404.
const app = createApp();
const client = await createTestClient(app);

useDatabase(app);
after(() => client.close());

test("GET /api/csrf-cookie: 204, and the XSRF-TOKEN cookie is set", async () => {
  const response = (await client.withoutCookies().getJson("/api/csrf-cookie")).assertNoContent();

  assert.match(String(response.headers.get("set-cookie")), /XSRF-TOKEN=/);
});

test("an address with no route: 404 as JSON, with a message and no stack", async () => {
  await client.getJson("/api/csrf-cookie");

  const missing = (await client.getJson("/api/nowhere")).assertNotFound();

  assert.equal(typeof missing.json("message"), "string");
  assert.equal(JSON.stringify(missing.json()).includes("stack"), false);
});
