import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { ConsoleKernel } from "@coven-js/coven";
import { useDatabase } from "@coven-js/testing";
import { createApp } from "#bootstrap/app";

// Backups: routes/console.ts schedules `backup:run` every night at 02:00, once even with several servers, and the commands for them are there. (A dump itself needs `mysqldump` on the machine, which
// the commands check; nothing is dumped here.)
const app = createApp();

useDatabase(app);

async function coven(...argv: string[]) {
  let text = "";
  const stdout = { write: (written: string) => void (text += written) };
  const [name = "", ...rest] = argv;
  // call(), not handle(): handle() ends by terminating the app, which closes the connection the test is still using.
  const kernel = new ConsoleKernel(app, { stdout, stderr: stdout, name: "npm run coven" });

  await app.boot();

  return { code: await kernel.call(name, rest), text };
}

test("the schedule lists backup:run, nightly at 02:00", async () => {
  const { code, text } = await coven("schedule:list");

  assert.equal(code, 0);
  assert.match(text, /0 2 \* \* \*\s+\|\s+backup:run/);
});

test("backup:run, backup:list, backup:clean and backup:restore are commands", () => {
  const listed = spawnSync(process.execPath, ["coven.ts", "list"], { encoding: "utf8", env: { ...process.env, APP_ENV: "testing" } });

  assert.equal(listed.status, 0, listed.stderr);

  for(const name of ["backup:run", "backup:list", "backup:clean", "backup:restore"])
    assert.ok(listed.stdout.includes(name), `${name} is listed`);
});
