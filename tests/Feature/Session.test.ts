import assert from "node:assert/strict";
import { after, test } from "node:test";
import { DB } from "@hex-js/hex";
import { createTestClient, useDatabase } from "@hex-js/testing";
import { createApp } from "#bootstrap/app";

// Sessions and CSRF (H16, H17) through the `api` group, as Ledger's pages meet them: the XSRF-TOKEN cookie
// asked for first, then sent back as X-XSRF-TOKEN with what changes things. Each test rolled back.
const app = createApp();
const client = await createTestClient(app);

useDatabase(app);
after(() => client.close());

test("GET /api/csrf-cookie: 204, a session, its cookie HttpOnly, and the XSRF-TOKEN cookie", async () => {
  const response = (await client.withoutCookies().getJson("/api/csrf-cookie"))
    .assertNoContent()
    .assertCookie("ledger_session")
    .assertCookie("XSRF-TOKEN");
  const session = response.headers.getSetCookie().find(cookie => cookie.startsWith("ledger_session="));
  const xsrf = response.headers.getSetCookie().find(cookie => cookie.startsWith("XSRF-TOKEN="));

  assert.match(session ?? "", /; HttpOnly; SameSite=Lax$/);
  assert.doesNotMatch(xsrf ?? "", /HttpOnly/);
  assert.equal(await DB.table("sessions").where("id", response.cookie("ledger_session") ?? "").count(), 1);
});

test("a session kept across requests, by its cookie", async () => {
  const first = await client.withoutCookies().getJson("/api/csrf-cookie");
  const second = await client.getJson("/api/csrf-cookie");

  assert.equal(second.cookie("ledger_session"), first.cookie("ledger_session"));
  assert.equal(second.cookie("XSRF-TOKEN"), first.cookie("XSRF-TOKEN"));
});

test("a POST without the CSRF token: 419", async () => {
  (await client.withoutCookies().postJson("/api/forgot-password", { email: "ama@mensah.test" }))
    .assertStatus(419)
    .assertExactJson({ message: "CSRF token mismatch." });
});

test("…with it, as Ledger sends it: let through", async () => {
  await client.withoutCookies().getJson("/api/csrf-cookie");
  (await client.postJson("/api/forgot-password", { email: "ama@mensah.test" })).assertNoContent();
});
