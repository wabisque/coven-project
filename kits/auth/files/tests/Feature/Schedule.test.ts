import assert from "node:assert/strict";
import { test } from "node:test";
import { ConsoleKernel, DB } from "@coven-js/coven";
import { useDatabase } from "@coven-js/testing";
import { createApp } from "#bootstrap/app";

// What the app does on its own: routes/console.ts schedules `auth:clear-resets` every fifteen minutes, and it deletes the password
// reset tokens whose hour has gone by — the fresh ones stay. Each test rolled back.
const app = createApp();

useDatabase(app);

async function coven(...argv: string[]) {
  let text = "";
  const stdout = { write: (written: string) => void (text += written) };
  const [name = "", ...rest] = argv;
  // call(), not handle(): handle() ends by terminating the app, which closes the connection the test is still using.
  const kernel = new ConsoleKernel(app, { stdout, stderr: stdout, name: "npm run coven" });

  await app.boot();

  const code = await kernel.call(name, rest);

  return { code, text };
}

test("the schedule lists auth:clear-resets, every fifteen minutes", async () => {
  const { code, text } = await coven("schedule:list");

  assert.equal(code, 0);
  assert.match(text, /\*\/15 \* \* \* \*\s+\|\s+auth:clear-resets/);
});

test("schedule:run runs it when it's due, and not when it isn't", async () => {
  const due = await coven("schedule:run", "--at=2026-11-29T08:15:00Z");
  const notDue = await coven("schedule:run", "--at=2026-11-29T08:16:00Z");

  assert.equal(due.code, 0);
  assert.match(due.text, /Running: {4}auth:clear-resets/);
  assert.match(due.text, /Deleted 0 expired reset tokens\./);
  assert.match(due.text, /Done: {7}auth:clear-resets/);
  assert.match(notDue.text, /No scheduled tasks are ready to run\./);
});

test("auth:clear-resets deletes the tokens older than their hour, and keeps the others", async () => {
  const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString().slice(0, 19).replace("T", " ");

  await DB.table("password_reset_tokens").insert([
    { email: "old@owusu.test", token: "a", created_at: minutesAgo(61) },
    { email: "older@owusu.test", token: "b", created_at: minutesAgo(600) },
    { email: "fresh@owusu.test", token: "c", created_at: minutesAgo(59) },
  ]);

  const { code, text } = await coven("auth:clear-resets");

  assert.equal(code, 0);
  assert.match(text, /Deleted 2 expired reset tokens\./);
  assert.deepEqual(await DB.table("password_reset_tokens").pluck("email"), ["fresh@owusu.test"]);
});
