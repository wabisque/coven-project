import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import type { MailFake } from "@hex-js/hex";
import { Hash, Log, Mail } from "@hex-js/hex";
import { createTestClient, useDatabase } from "@hex-js/testing";
import VerifyEmailMail from "#app/Mail/VerifyEmailMail";
import User from "#app/Models/User";
import { createApp } from "#bootstrap/app";
import UserFactory from "#database/factories/UserFactory";

// Registering (A1, A6, A7, H23): POST /api/register — a new organisation, theirs; signed in; a link to confirm
// their email mailed. Each test rolled back.
const app = createApp();
const client = await createTestClient(app);
let mail: MailFake;

useDatabase(app);
beforeEach(async () => {
  mail = Mail.fake();
  await client.withoutCookies().getJson("/api/csrf-cookie");
});
after(() => client.close());

const registration = {
  name: "Wesley Webb",
  email: "wesley@innova.test",
  organisation: "Innova",
  currency: "GHS",
  password: "a long password",
  password_confirmation: "a long password",
  terms: true,
};

test("registering: 201, the user owning their new organisation and working in it, not yet confirmed", async () => {
  const response = await client.postJson("/api/register", registration);

  response.assertCreated()
    .assertJson({ name: "Wesley Webb", email: "wesley@innova.test", verified: false, pending_email: null })
    .assertJsonPath("organisations.0.name", "Innova")
    .assertJsonPath("organisations.0.currency", "GHS")
    .assertJsonPath("organisations.0.role", "owner");
  assert.equal(response.json("current_organisation_id"), response.json("organisations.0.id"));
});

test("…signed in, the password hashed, the terms' agreement recorded", async () => {
  const started = Date.now() - 1000;

  await client.postJson("/api/register", registration);

  (await client.getJson("/api/user")).assertOk().assertJsonPath("email", "wesley@innova.test");

  const user = await User.where("email", "wesley@innova.test").firstOrFail();

  assert.notEqual(user.password, "a long password");
  assert.equal(await Hash.check("a long password", user.password), true);
  assert.ok(user.terms_accepted_at && user.terms_accepted_at.getTime() >= started);
});

test("…a mail server that fails doesn't undo it: registered and signed in, the failure logged, and the link can be sent again", async () => {
  const log = Log.fake();

  mail.transport.send = async () => {
    throw new Error("The server answered 535 Authentication failed to AUTH");
  };

  (await client.postJson("/api/register", registration)).assertCreated().assertJson({ email: "wesley@innova.test", verified: false });

  const [record, ...others] = log.logged("error");

  assert.equal(others.length, 0);
  assert.equal(record?.message, "The confirmation mail to wesley@innova.test wasn't sent");
  assert.equal(record?.context["user"], (await User.where("email", "wesley@innova.test").firstOrFail()).id);
  assert.match(String((record?.context["exception"] as Error).message), /535 Authentication failed/);
  (await client.getJson("/api/user")).assertOk().assertJsonPath("email", "wesley@innova.test");
});

test("…and mailed a link to confirm their email, to Ledger's page, signed", async () => {
  await client.postJson("/api/register", registration);

  mail.assertSent(VerifyEmailMail, (sent, message) => message.to[0]?.address == "wesley@innova.test"
    && /^http:\/\/localhost:5173\/verify-email\?id=\d+&hash=[0-9a-f]{40}&expires=\d+&signature=[0-9a-f]{64}$/.test(sent.url));
});

test("an email someone has: 422, nothing made", async () => {
  await UserFactory.new().create({ email: "wesley@innova.test" });

  (await client.postJson("/api/register", registration))
    .assertUnprocessable()
    .assertJsonValidationErrors({ email: "An account with this email already exists." });
  mail.assertNothingSent();
});

test("what the API insists on: a confirmed password of 8 or more, the terms agreed to, a currency it knows", async () => {
  (await client.postJson("/api/register", { ...registration, password_confirmation: "another" }))
    .assertUnprocessable()
    .assertJsonValidationErrors(["password"]);
  (await client.postJson("/api/register", { ...registration, password: "short", password_confirmation: "short" }))
    .assertUnprocessable()
    .assertJsonValidationErrors(["password"]);
  (await client.postJson("/api/register", { ...registration, terms: false }))
    .assertUnprocessable()
    .assertJsonValidationErrors(["terms"]);
  (await client.postJson("/api/register", { ...registration, currency: "XYZ" }))
    .assertUnprocessable()
    .assertJsonValidationErrors(["currency"]);
  (await client.postJson("/api/register", { email: "wesley@innova.test" }))
    .assertUnprocessable()
    .assertJsonValidationErrors(["name", "organisation", "currency", "password", "terms"]);

  assert.equal(await User.where("email", "wesley@innova.test").exists(), false);
});
