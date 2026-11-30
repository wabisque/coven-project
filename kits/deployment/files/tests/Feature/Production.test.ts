import assert from "node:assert/strict";
import { after, test } from "node:test";
import { ConsoleKernel } from "@coven-js/coven";
import { createTestClient, useDatabase } from "@coven-js/testing";
import { createApp } from "#bootstrap/app";

// What running the app for real asks of it: `/up` and `/health` answered without a session and without being logged; the security headers on every response — a refused request's too; CORS that
// allows no other origin until CORS_ORIGINS says; and `doctor` and `health:check` as commands.
const app = createApp();
const client = await createTestClient(app);

useDatabase(app);
after(() => client.close());

async function coven(...argv: string[]) {
  let text = "";
  const stdout = { write: (written: string) => void (text += written) };
  const [name = "", ...rest] = argv;
  const kernel = new ConsoleKernel(app, { stdout, stderr: stdout, name: "npm run coven" });

  await app.boot();

  return { code: await kernel.call(name, rest), text };
}

test("/up answers 200 with no session and no database", async () => {
  const answer = await client.getJson("/up");

  answer.assertOk();
  assert.equal(answer.json("status"), "ok");
});

test("/health runs the checks: the database, the cache and storage answer; a scheduler that hasn't run is a warning, so it serves (200, degraded), never cached", async () => {
  const answer = await client.getJson("/health");

  // While debugging (the tests' APP_DEBUG) a check is its whole result; otherwise just its status.
  const status = (name: string) => {
    const check = answer.json(`checks.${name}`) as string | { status: string };

    return typeof check == "string" ? check : check.status;
  };

  answer.assertOk();
  assert.equal(answer.json("status"), "degraded");
  assert.equal(status("database"), "ok");
  assert.equal(status("cache"), "ok");
  assert.equal(status("storage"), "ok");
  assert.equal(status("schedule"), "warn");
  // {{#if backups}}
  assert.equal(status("backup"), "warn");
  // {{/if}}
  assert.equal(answer.headers.get("cache-control") ?? undefined, "no-store");
});

test("every response has the security headers — a 404 too — and no HSTS over plain HTTP", async () => {
  for(const answer of [await client.getJson("/up"), await client.getJson("/api/nowhere")]) {
    assert.equal(answer.headers.get("x-content-type-options") ?? undefined, "nosniff");
    assert.equal(answer.headers.get("x-frame-options") ?? undefined, "DENY");
    assert.equal(answer.headers.get("referrer-policy") ?? undefined, "strict-origin-when-cross-origin");
    assert.equal(answer.headers.get("content-security-policy") ?? undefined, "default-src 'none'; frame-ancestors 'none'");
    assert.equal(answer.headers.get("strict-transport-security") ?? undefined, undefined);
  }
});

test("health:check and doctor are commands", async () => {
  const checked = await coven("health:check");
  const audited = await coven("doctor");

  assert.equal(checked.code, 0);
  assert.match(checked.text, /ok\s+database/);
  assert.match(audited.text, /APP_DEBUG|APP_ENV/);
  assert.equal(audited.code, 1, "the tests' own environment is not a production one: doctor says so, and ends 1");
});

test("another origin gets no CORS headers until CORS_ORIGINS lists it", async () => {
  // Last in the file: withHeaders() stays on the client it's called on.
  const request = await client.withHeaders({ Origin: "https://evil.example" }).getJson("/api/csrf-cookie");

  assert.equal(request.headers.get("access-control-allow-origin") ?? undefined, undefined);
  assert.equal(request.headers.get("access-control-allow-credentials") ?? undefined, undefined);
});
