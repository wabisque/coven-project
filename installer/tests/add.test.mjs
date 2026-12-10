// `coven add`: an option laid over a project that was made without it. The oracle is `coven new`: adding an option to a project nobody has changed gives the files `coven new --with=<option>` makes.
// Nothing here installs or asks the network (`--no-install`).
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { run as add } from "../lib/add.mjs";
import { OPTIONS, walk } from "../lib/compose.mjs";
import { run as make } from "../lib/new.mjs";

function terminal() {
  const output = new PassThrough();
  let written = "";

  output.on("data", chunk => written += chunk);

  return { output, input: new PassThrough(), text: () => written.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "") };
}

const folder = () => join(mkdtempSync(join(tmpdir(), "coven-add-test-")), "north-star-school");
const read = (path, file) => readFileSync(join(path, file), "utf8");
const manifestOf = path => JSON.parse(read(path, "package.json"));

async function made(...flags) {
  const path = folder();

  assert.equal(await make([path, "--no-install", ...flags], terminal()), 0);

  return path;
}

async function added(path, words, ...flags) {
  const io = terminal();
  const code = await add([...words, path, "--no-install", ...flags], io);

  return { code, said: io.text() };
}

// Every file of a project but what's its own to differ: the key `.env` was made with, and the README that says what was chosen.
const files = path => new Map(walk(path).map(file => [relative(path, file), file]).filter(([name]) => name != "README.md" && !name.startsWith("node_modules/")));
const withoutKey = text => text.replace(/^APP_KEY=.*$/m, "APP_KEY=");

// `unordered`: the env files' and config.d.ts's lines are compared as a set, for what's added to a project that has options already comes after theirs, not in the options' own order.
const settled = (name, text, unordered) => unordered && (/(^|\/)\.env/.test(name) || name == "config/config.d.ts") ? withoutKey(text).split("\n").filter(Boolean).sort().join("\n") : withoutKey(text);

function sameProject(left, right, unordered = false) {
  const [mine, theirs] = [files(left), files(right)];

  assert.deepEqual([...mine.keys()].sort(), [...theirs.keys()].sort());

  for(const [name, path] of mine) {
    if(name == "package.json")
      assert.deepEqual(JSON.parse(readFileSync(path, "utf8")), JSON.parse(readFileSync(theirs.get(name), "utf8")), name);
    else
      assert.equal(settled(name, readFileSync(path, "utf8"), unordered), settled(name, readFileSync(theirs.get(name), "utf8"), unordered), name);

    assert.equal(statSync(path).mode & 0o777, statSync(theirs.get(name)).mode & 0o777, `${name}'s mode`);
  }
}

for(const option of OPTIONS)
  test(`adding ${option} to a plain project makes what coven new --with=${option} makes`, async () => {
    const plain = await made();
    const { code, said } = await added(plain, [option]);

    assert.equal(code, 0, said);
    assert.deepEqual(manifestOf(plain).coven.with, [option]);
    sameProject(plain, await made(`--with=${option}`));
  });

test("adding to a project that has other options makes what having them all makes, in the options' own order", async () => {
  const plain = await made("--with=files");
  const { code, said } = await added(plain, ["realtime,deployment"]);

  assert.equal(code, 0, said);
  assert.deepEqual(manifestOf(plain).coven.with, ["realtime", "files", "deployment"]);
  sameProject(plain, await made("--with=realtime,files,deployment"), true);
});

test("an option's files that the project has are left alone, and said", async () => {
  const plain = await made();

  mkdirSync(join(plain, "deploy"), { recursive: true });
  writeFileSync(join(plain, "deploy/deploy.sh"), "#!/bin/sh\necho mine\n");

  const { code, said } = await added(plain, ["deployment"]);

  assert.equal(code, 0, said);
  assert.equal(read(plain, "deploy/deploy.sh"), "#!/bin/sh\necho mine\n");
  assert.match(said, /Left alone[^]*deploy\/deploy\.sh/);
  assert.ok(existsSync(join(plain, "deploy/build-release.sh")), "what it doesn't have is added");
});

test("a marker the project has lost is said, with the lines to add; the rest is done", async () => {
  const plain = await made();
  const app = read(plain, "bootstrap/app.ts");

  writeFileSync(join(plain, "bootstrap/app.ts"), app.replace(/@coven:providers/g, "providers"));

  const { code, said } = await added(plain, ["backups"]);

  assert.equal(code, 0, said);
  assert.match(said, /By hand: bootstrap\/app\.ts has no single @coven:providers marker/);
  assert.match(said, / {3}BackupServiceProvider,/);
  assert.ok(read(plain, "bootstrap/app.ts").includes("BackupServiceProvider,"), "the import marker was still there");
  assert.ok(existsSync(join(plain, "config/backup.ts")));
  assert.deepEqual(manifestOf(plain).coven.with, ["backups"]);
});

test("the project's own .env values and its own changes to a wiring file stay", async () => {
  const plain = await made();

  writeFileSync(join(plain, ".env"), `${read(plain, ".env")}BACKUP_KEEP=99\n`);
  writeFileSync(join(plain, "bootstrap/app.ts"), `// mine\n${read(plain, "bootstrap/app.ts")}`);

  const { code, said } = await added(plain, ["backups"]);

  assert.equal(code, 0, said);
  assert.match(read(plain, ".env"), /^BACKUP_KEEP=99$/m);
  assert.equal(read(plain, ".env").match(/^BACKUP_KEEP=/gm).length, 1);
  assert.ok(read(plain, "bootstrap/app.ts").startsWith("// mine\n"));
  assert.match(read(plain, ".env.example"), /^BACKUP_KEEP=/m);
});

test("what's added twice is added once", async () => {
  const plain = await made();

  await added(plain, ["backups"]);

  const once = read(plain, "bootstrap/app.ts");
  const { code, said } = await added(plain, ["backups"]);

  assert.equal(code, 0);
  assert.match(said, /has backups already/);
  assert.equal(read(plain, "bootstrap/app.ts"), once);
});

test("lines the project has put in by hand aren't put in again", async () => {
  const plain = await made();
  const app = read(plain, "bootstrap/app.ts");

  // The imports and the provider, as someone adding Backups themselves would.
  writeFileSync(join(plain, "bootstrap/app.ts"), app.replace(/^(.*@coven:coven-imports.*)$/m, "  BackupServiceProvider,\n$1").replace(/^(.*@coven:providers.*)$/m, "      BackupServiceProvider,\n$1"));

  const { code, said } = await added(plain, ["backups"]);

  assert.equal(code, 0, said);
  assert.equal(read(plain, "bootstrap/app.ts").match(/BackupServiceProvider/g).length, 2);
});

test("--dry-run says what would be added and changes nothing", async () => {
  const plain = await made();
  const before = manifestOf(plain);
  const { code, said } = await added(plain, ["deployment"], "--dry-run");

  assert.equal(code, 0);
  assert.match(said, /Would add \d+ files/);
  assert.match(said, /nothing was changed/);
  assert.ok(!existsSync(join(plain, "deploy")));
  assert.deepEqual(manifestOf(plain), before);
});

test("an option the installer doesn't have, and an option that needs another", async () => {
  const plain = await made();

  assert.match((await added(plain, ["queues"])).said, /Unknown option: queues\. The options are realtime, backups, files, deployment/);
  assert.equal((await added(plain, ["queues"])).code, 1);
  assert.equal((await add([], terminal())), 1);
});

test("a folder that isn't a Coven project", async () => {
  const empty = mkdtempSync(join(tmpdir(), "coven-add-empty-"));

  assert.equal((await added(empty, ["files"])).code, 1);
  assert.match((await added(empty, ["files"])).said, /no package\.json/);

  writeFileSync(join(empty, "package.json"), JSON.stringify({ name: "other", dependencies: { express: "^5.0.0" } }));
  assert.match((await added(empty, ["files"])).said, /isn't a Coven project/);
});

test("a project that doesn't record what it was made with has it worked out, and is added to", async () => {
  const plain = await made("--with=backups");
  const manifest = manifestOf(plain);

  delete manifest.coven;
  writeFileSync(join(plain, "package.json"), JSON.stringify(manifest, null, 2));

  const { code, said } = await added(plain, ["files"]);

  assert.equal(code, 0, said);
  assert.deepEqual(manifestOf(plain).coven.with, ["backups", "files"]);
  assert.ok(existsSync(join(plain, "config/exports.ts")));
});
