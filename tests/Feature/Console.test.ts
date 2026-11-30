import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";

// The command line, as `npm run coven`: `list` names the commands, and a command that doesn't exist says so.
const coven = (...args: string[]) => spawnSync(process.execPath, ["coven.ts", ...args], { encoding: "utf8", env: { ...process.env, APP_ENV: "testing" } });

test("`coven list` names the commands the packages bring, among them migrate, queue:work and schedule:run", () => {
  const listed = coven("list");

  assert.equal(listed.status, 0, listed.stderr);

  for(const name of ["migrate", "queue:work", "schedule:run", "key:generate"])
    assert.ok(listed.stdout.includes(name), `${name} is listed`);
});

test("a command that isn't there fails, saying so", () => {
  const missing = coven("nonsense:command");

  assert.notEqual(missing.status, 0);
  assert.match(missing.stdout + missing.stderr, /nonsense:command/);
});
