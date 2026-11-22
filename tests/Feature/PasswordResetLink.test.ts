import { after, beforeEach, test } from "node:test";
import { createTestClient, useDatabase } from "@hex-js/testing";
import { createApp } from "#bootstrap/app";

// Asking for a password reset link: POST /api/forgot-password, its XSRF-TOKEN cookie asked for first, as
// Ledger does.
const app = createApp();
const client = await createTestClient(app);

useDatabase(app);
beforeEach(() => client.getJson("/api/csrf-cookie"));
after(() => client.close());

test("an email asks for a link: 204, the same whether or not there's an account", async () => {
  (await client.postJson("/api/forgot-password", { email: "ama@mensah.test" })).assertNoContent();
  (await client.postJson("/api/forgot-password", { email: "nobody@ledger.test" })).assertNoContent();
});

test("the email is required, and must be one: 422, in Laravel's shape", async () => {
  (await client.postJson("/api/forgot-password", {}))
    .assertUnprocessable()
    .assertExactJson({ message: "The email field is required.", errors: { email: ["The email field is required."] } });

  (await client.postJson("/api/forgot-password", { email: "ama" }))
    .assertUnprocessable()
    .assertJsonValidationErrors({ email: "must be a valid email address" });
});

test("only POST: 405, saying so", async () => {
  (await client.getJson("/api/forgot-password")).assertMethodNotAllowed().assertHeader("allow", "POST, OPTIONS");
});
