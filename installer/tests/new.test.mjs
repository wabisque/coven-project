// `coven new`: a project made with everything said on the command line (nothing installed, no one asked), the one it refuses, and a whole interactive session typed into a terminal — the kit
// chosen with the arrows, the options ticked, the answers to the rest — that makes the same project the flags would.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { run, slugOf, titleOf } from "../lib/new.mjs";

function terminal(tty = false) {
  const input = new PassThrough();
  const output = new PassThrough();
  let written = "";

  input.isTTY = tty;
  input.setRawMode = () => input;
  output.isTTY = tty;
  output.on("data", chunk => written += chunk);

  return { input, output, text: () => written.replace(/\x1b\[[0-9;]*[A-Za-z]/g, ""), press: async (...keys) => { for(const key of keys) { await new Promise(resolve => setImmediate(resolve)); input.write(key); } } };
}

const folder = () => join(mkdtempSync(join(tmpdir(), "coven-new-")), "north-star-school");
const read = (path, file) => readFileSync(join(path, file), "utf8");

test("names: a folder is a slug for the database and the cookie, and a title for people", () => {
  assert.equal(slugOf("north-star School"), "north_star_school");
  assert.equal(slugOf("2026-app"), "app_2026_app");
  assert.equal(titleOf("north-star-school"), "North Star School");
});

test("with everything said: the project, its .env with a key of its own and the database named, and what to do next", async () => {
  const path = folder();
  const io = terminal();
  const code = await run([path, "--kit=organisations", "--with=files,backups", "--no-install"], io);

  assert.equal(code, 0, io.text());
  assert.ok(existsSync(join(path, "app/Models/Organisation.ts")) && existsSync(join(path, "app/Exports/Exporter.ts")) && existsSync(join(path, "config/backup.ts")));
  assert.match(read(path, ".env"), /^APP_KEY=base64:[A-Za-z0-9+/=]{44}$/m);
  assert.match(read(path, ".env"), /^DB_DATABASE=north_star_school$/m);
  assert.match(read(path, ".env.testing"), /^DB_DATABASE=north_star_school_testing$/m);
  assert.match(read(path, ".env"), /^APP_NAME="North Star School"$/m);
  assert.notEqual(read(path, ".env").match(/^APP_KEY=(.*)$/m)[1], read(path, ".env.testing").match(/^APP_KEY=(.*)$/m)[1], "the app's key isn't the tests'");
  assert.match(io.text(), /North Star School is in/);
  assert.match(io.text(), /npm install/);
  assert.match(io.text(), /node coven migrate/);
});

test("the starter's own verify and matrix scripts, which need installer/, aren't in a project", async () => {
  const path = folder();

  await run([path, "--kit=none", "--no-install"], terminal());

  const { scripts } = JSON.parse(read(path, "package.json"));

  assert.ok(scripts.test && scripts.typecheck && scripts.coven);
  assert.ok(!("verify" in scripts) && !("matrix" in scripts), JSON.stringify(scripts));
});

test("--db names the database; --name the app", async () => {
  const path = folder();
  const io = terminal();

  await run([path, "--kit=none", "--db=school_live", "--name=Gradebook", "--no-install"], io);

  assert.match(read(path, ".env"), /^DB_DATABASE=school_live$/m);
  assert.match(read(path, ".env.testing"), /^DB_DATABASE=school_live_testing$/m);
  assert.match(read(path, "config/app.ts"), /"Gradebook"/);
  assert.ok(!existsSync(join(path, "app/Models/User.ts")), "the bare kit has no users");
});

test("it refuses what can't be: a kit that isn't one, an option that isn't, one that needs what isn't chosen, a folder with things in it", async () => {
  for(const [flags, message] of [[["--kit=teams"], /starter kit must be one of/], [["--with=magic"], /Unknown option/], [["--kit=none", "--with=realtime"], /Realtime needs auth/]]) {
    const io = terminal();

    assert.equal(await run([folder(), ...flags, "--no-install"], io), 1);
    assert.match(io.text(), message);
  }

  const full = folder();

  mkdirSync(full, { recursive: true });
  writeFileSync(join(full, "keep.txt"), "mine");

  const io = terminal();

  assert.equal(await run([full, "--no-install"], io), 1);
  assert.match(io.text(), /isn't empty/);
  assert.equal(readFileSync(join(full, "keep.txt"), "utf8"), "mine");
});

test("with no folder and no one to ask: usage, and a failure; --help is usage and a success", async () => {
  const io = terminal();

  assert.equal(await run([], io), 1);
  assert.match(io.text(), /Usage: coven new/);
  assert.equal(await run(["--help"], terminal()), 0);
});

test("an interactive session: the arrows choose the kit, space ticks options (Realtime can't be, with no kit), the rest are answered — the same project the flags make", async () => {
  const path = folder();
  const io = terminal(true);
  const done = run([path], io);

  // Kit: Auth is lit first; down to Organisations. Options: Realtime (down 0, space), Backups, Files, Deployment: tick Realtime, Backups and Deployment. Database: the default. Install: no.
  await io.press("\x1b[B", "\r");
  await io.press(" ", "\x1b[B", " ", "\x1b[B", "\x1b[B", " ", "\r");
  await io.press("\r");
  await io.press("n", "\r");

  assert.equal(await done, 0, io.text());

  const text = io.text();

  assert.match(text, /Which starter kit would you like\?/);
  assert.match(text, /Which optional features\?/);
  assert.ok(existsSync(join(path, "app/Models/Organisation.ts")), "Organisations");
  assert.ok(existsSync(join(path, "config/broadcasting.ts")), "Realtime");
  assert.ok(existsSync(join(path, "config/backup.ts")), "Backups");
  assert.ok(existsSync(join(path, "deploy/north_star_school-websockets.service")), "Deployment, with Realtime's unit");
  assert.ok(!existsSync(join(path, "app/Exports")), "no Files");
});

test("the bare kit can't tick Realtime: it's shown disabled, with why", async () => {
  const io = terminal(true);
  const done = run([folder()], io);

  await io.press("\x1b[A", "\r");
  await io.press(" ", "\r");
  await io.press("\r");
  await io.press("n", "\r");
  await done;

  assert.match(io.text(), /Realtime — needs auth/);
  assert.ok(!/Realtime, /.test(io.text()) && !/◇ Which optional features\?\s+│ Realtime/.test(io.text()), "it wasn't taken");
});
