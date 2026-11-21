import { test } from "node:test";
import assert from "node:assert/strict";
import { ConsoleKernel } from "@hex-js/hex";
import { createApp } from "#bootstrap/app";

// Hex's command line, as hex.ts runs it: the database's commands are there.
test("hex lists the database's commands", async () => {
  let text = "";
  const stdout = { write: (written: string) => void (text += written) };
  const code = await new ConsoleKernel(createApp(), { stdout, stderr: stdout, name: "npm run hex" }).handle(["list"]);

  assert.equal(code, 0);
  assert.match(text, /npm run hex <command>/);

  for(const command of ["migrate", "migrate:rollback", "migrate:fresh", "migrate:status", "make:migration", "db:seed", "db:types"])
    assert.match(text, new RegExp(`\\n  ${command} `));
});
