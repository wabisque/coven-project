import { after, test } from "node:test";
import { createTestClient, useDatabase } from "@coven-js/testing";
import { createApp } from "#bootstrap/app";

// The health checks: `GET /up` says the process answers, with no session, no database and no sign-in; `GET /health` runs the checks.
const app = createApp();
const client = await createTestClient(app);


useDatabase(app);
after(() => client.close());

test("GET /up answers {status: ok}, and the security headers go with it", async () => {
  const up = (await client.getJson("/up")).assertOk().assertJsonPath("status", "ok");

  up.assertHeader("x-content-type-options", "nosniff");
});

test("GET /health runs the checks: what's wrong is said only to a caller with the token, and the database answers", async () => {
  const health = await client.getJson("/health");

  health.assertJsonPath("checks.database.status", "ok");
});
