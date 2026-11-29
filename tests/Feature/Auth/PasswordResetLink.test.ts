import { after, beforeEach, test } from "node:test";
import type { MailFake } from "@hex-js/hex";
import { DB, Mail } from "@hex-js/hex";
import { createTestClient, useDatabase } from "@hex-js/testing";
import ResetPasswordMail from "#app/Mail/ResetPasswordMail";
import { createApp } from "#bootstrap/app";
import UserFactory from "#database/factories/UserFactory";

// Asking for a password reset link: POST /api/forgot-password, its XSRF-TOKEN cookie asked for first, as Ledger
// does; mail kept by Mail.fake(); each test rolled back.
const app = createApp();
const client = await createTestClient(app);
let mail: MailFake;

useDatabase(app);
beforeEach(async () => {
  mail = Mail.fake();
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
after(() => client.close());

test("an account's email: its link mailed, to Ledger's page with the token and the email; 204", async () => {
  await UserFactory.new().create({ name: "Ama", email: "ama@mensah.test" });

  (await client.postJson("/api/forgot-password", { email: "ama@mensah.test" })).assertNoContent();

  mail.assertQueued(ResetPasswordMail, (sent, message) => message.to[0]?.address == "ama@mensah.test"
    && sent.name == "Ama"
    && /^http:\/\/localhost:5173\/reset-password\?token=[0-9a-f]{64}&email=ama%40mensah\.test$/.test(sent.url));
  mail.assertQueuedTimes(ResetPasswordMail, 1);
});

test("an email no one has: the same 204, nothing mailed", async () => {
  (await client.postJson("/api/forgot-password", { email: "nobody@ledger.test" })).assertNoContent();

  mail.assertNothingQueued();
});

test("asked again within a minute: the same 204, no second link", async () => {
  await UserFactory.new().create({ email: "ama@mensah.test" });

  (await client.postJson("/api/forgot-password", { email: "ama@mensah.test" })).assertNoContent();
  (await client.postJson("/api/forgot-password", { email: "ama@mensah.test" })).assertNoContent();

  mail.assertQueuedTimes(ResetPasswordMail, 1);
});

test("the token kept only as its SHA-256", async () => {
  await UserFactory.new().create({ email: "ama@mensah.test" });
  await client.postJson("/api/forgot-password", { email: "ama@mensah.test" });

  const [sent] = mail.queued(ResetPasswordMail);
  const token = new URL(sent?.url ?? "").searchParams.get("token");
  const kept = await DB.table("password_reset_tokens").where("email", "ama@mensah.test").value("token");

  if(!token || kept == token || kept?.length != 64)
    throw new Error(`The token was kept as it was sent, or not at all: ${kept}`);
});

test("the email is required, and must be one: 422, in Laravel's shape", async () => {
  (await client.postJson("/api/forgot-password", {}))
    .assertUnprocessable()
    .assertExactJson({ message: "The email field is required.", errors: { email: ["The email field is required."] } });

  (await client.postJson("/api/forgot-password", { email: "ama" }))
    .assertUnprocessable()
    .assertJsonValidationErrors({ email: "must be a valid email address" });
});

test("more than 6 a minute from one client: 429", async () => {
  for(let request = 0; request < 6; request++)
    await client.postJson("/api/forgot-password", { email: `someone${request}@ledger.test` });

  (await client.postJson("/api/forgot-password", { email: "ama@mensah.test" })).assertStatus(429).assertHeader("retry-after");
});

test("only POST: 405, saying so", async () => {
  (await client.getJson("/api/forgot-password")).assertMethodNotAllowed().assertHeader("allow", "POST, OPTIONS");
});
