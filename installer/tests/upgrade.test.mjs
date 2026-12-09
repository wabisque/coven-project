// `coven upgrade`: the versions and the changelog it reads, the bump of the project's ranges (and what it leaves), and what it says about a project against the starter — nothing for one just made,
// the file, the .env key and the wiring line a project has lost, and the kit worked out when package.json doesn't say it. Nothing here installs or asks the network.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { run as make } from "../lib/new.mjs";
import { bump, compareVersions, currentVersion, noteworthy, releases, run as upgrade } from "../lib/upgrade.mjs";

// 9.9.0 is a release that doesn't exist, newer than the installer's own version whichever that is: a project just made is at the installer's, and `coven upgrade` moves it up to this.
const CHANGELOG = `# Changelog

## [Unreleased]

### Changed

- Not out yet.

## [9.9.0] - 2027-01-02

### Added

- A new thing.

### Changed

- **A flex row no longer shares its room.** Use
  \`justify-content\` instead.

### Upgrading

- Run \`node coven migrate\` for the new sessions table.

## [0.3.1] - 2026-12-06

### Fixed

- A fix.

## [0.3.0] - 2026-12-06

### Changed

- Sessions are kept hashed.

### Removed

- A removed thing.
`;

function terminal() {
  const output = new PassThrough();
  let written = "";

  output.on("data", chunk => written += chunk);

  return { output, input: new PassThrough(), text: () => written.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "") };
}

const folder = () => join(mkdtempSync(join(tmpdir(), "coven-upgrade-test-")), "north-star-school");
const read = (path, file) => readFileSync(join(path, file), "utf8");
const manifestOf = path => JSON.parse(read(path, "package.json"));
const env = (extra = {}) => ({ changelog: CHANGELOG, version: "9.9.0", latest: () => null, ...extra });

async function made(...flags) {
  const path = folder();

  assert.equal(await make([path, "--no-install", ...flags], terminal()), 0);

  return path;
}

test("versions compare by number, not by text", () => {
  assert.equal(compareVersions("0.10.0", "0.9.0"), 1);
  assert.equal(compareVersions("1.0.0", "1.0.0"), 0);
  assert.equal(compareVersions("v0.3.1", "9.9.0"), -1);
});

test("the changelog is read by release; [Unreleased] isn't one, and a bullet runs over its indented lines", () => {
  const found = releases(CHANGELOG);

  assert.deepEqual(found.map(release => release.version), ["9.9.0", "0.3.1", "0.3.0"]);
  assert.deepEqual(found[0].sections.Changed, ["**A flex row no longer shares its room.** Use `justify-content` instead."]);
});

test("what's noteworthy is what's after the version the project has, up to the one it moves to: Upgrading, Changed, Removed — not Added or Fixed", () => {
  const notes = noteworthy(CHANGELOG, "0.3.0", "9.9.0");

  assert.deepEqual(notes.map(note => `${note.version} ${note.section}`), ["9.9.0 Upgrading", "9.9.0 Changed"]);
  assert.deepEqual(noteworthy(CHANGELOG, "0.2.0", "0.3.1").map(note => note.section), ["Changed", "Removed"]);
  assert.deepEqual(noteworthy(CHANGELOG, "9.9.0", "9.9.0"), []);
});

test("bump points @coven-js ranges at the version, and leaves a path or a link to its owner", () => {
  const manifest = { dependencies: { "@coven-js/coven": "^0.2.0", mysql2: "^3.0.0", "@coven-js/pdf": "file:../pdf" }, devDependencies: { "@coven-js/testing": "~0.2.0" } };
  const { bumped, left } = bump(manifest, "9.9.0");

  assert.deepEqual(bumped, ["@coven-js/coven", "@coven-js/testing"]);
  assert.deepEqual(left, ["@coven-js/pdf (file:../pdf)"]);
  assert.equal(manifest.dependencies["@coven-js/coven"], "^9.9.0");
  assert.equal(manifest.devDependencies["@coven-js/testing"], "^9.9.0");
  assert.equal(manifest.dependencies.mysql2, "^3.0.0");
  assert.equal(currentVersion("/nowhere", { dependencies: { "@coven-js/coven": "^0.2.1" } }), "0.2.1");
});

test("coven new records what the project was made of in package.json", async () => {
  const path = await made("--kit=auth", "--with=files");

  assert.deepEqual({ ...manifestOf(path).coven, starter: undefined }, { starter: undefined, kit: "auth", with: ["files"], name: "North Star School" });
  assert.match(manifestOf(path).coven.starter, /^\d+\.\d+\.\d+/);
});

test("a project just made: its ranges are bumped, the changelog is shown, and nothing differs from the starter", async () => {
  const path = await made("--kit=auth", "--with=files,backups");
  const io = terminal();
  const before = manifestOf(path);

  assert.equal(await upgrade([path, "--no-install"], io, env()), 0, io.text());
  assert.equal(manifestOf(path).dependencies["@coven-js/coven"], "^9.9.0");
  assert.equal(manifestOf(path).devDependencies["@coven-js/testing"], "^9.9.0");
  assert.deepEqual(manifestOf(path).coven, before.coven, "what it was made of is left as it was");
  assert.match(io.text(), /Pointed @coven-js\/coven, @coven-js\/testing at \^9\.9\.0/);
  assert.match(io.text(), /9\.9\.0 Upgrading\s+Run `node coven migrate`/);
  assert.match(io.text(), /9\.9\.0 Changed\s+A flex row no longer shares its room\. Use `justify-content` instead\./);
  assert.match(io.text(), /auth \+ files, backups, recorded in package.json/);
  assert.match(io.text(), /Nothing: it has what the starter has\./);
  assert.ok(!/Not out yet/.test(io.text()), "[Unreleased] isn't shown");
});

test("a file lost, an .env key missing and a wiring line the starter has: each is said; a file of the app's own that differs isn't", async () => {
  const path = await made("--kit=auth", "--no-install");
  const config = read(path, "config/session.ts");

  rmSync(join(path, "app/Models/User.ts"));
  writeFileSync(join(path, "config/session.ts"), config.replace(/lifetime/g, "lifetimeX"));
  writeFileSync(join(path, ".env"), read(path, ".env").replace(/^SESSION_LIFETIME=.*\n/m, ""));
  writeFileSync(join(path, "app/Http/Controllers/AuthenticationController.ts"), `${read(path, "app/Http/Controllers/AuthenticationController.ts")}\n// the school's own addition\n`);

  const io = terminal();

  assert.equal(await upgrade([path, "--dry-run"], io, env()), 0, io.text());

  const text = io.text();

  assert.match(text, /Files the starter has and the project doesn't:\s+app\/Models\/User\.ts/);
  assert.match(text, /config\/session\.ts/);
  assert.match(text, /\.env\.example has and the project's \.env doesn't: SESSION_LIFETIME/);
  assert.ok(!/AuthenticationController/.test(text), "the app's own files aren't compared");
  assert.match(text, /nothing was changed/);
  assert.equal(manifestOf(path).dependencies["@coven-js/coven"].startsWith("^9.9.0"), false, "a dry run changes nothing");
});

test("without a record, the kit and options are worked out from the project's files", async () => {
  const path = await made("--kit=auth", "--with=backups,deployment");
  const manifest = manifestOf(path);

  delete manifest.coven;
  writeFileSync(join(path, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);

  const io = terminal();

  assert.equal(await upgrade([path, "--dry-run"], io, env()), 0, io.text());
  assert.match(io.text(), /auth \+ backups, deployment, worked out from its files/);
  assert.match(io.text(), /Nothing: it has what the starter has\./);
});

test("a project made with a kit that's gone (Organisations, or None) is bumped and given the changelog, and told there's no starter to compare it with", async () => {
  const path = await made("--kit=auth");
  const manifest = manifestOf(path);

  manifest.coven.kit = "organisations";
  writeFileSync(join(path, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);

  const io = terminal();

  assert.equal(await upgrade([path, "--no-install"], io, env()), 0, io.text());
  assert.equal(manifestOf(path).dependencies["@coven-js/coven"], "^9.9.0");
  assert.match(io.text(), /The organisations kit is gone from the starter/);
  assert.ok(!/Against the starter/.test(io.text()));

  // With no record, a project that has none of Auth's files was made with None.
  const bare = await made("--kit=auth");
  const plain = manifestOf(bare);

  delete plain.coven;
  writeFileSync(join(bare, "package.json"), `${JSON.stringify(plain, null, 2)}\n`);

  for(const folder of ["app/Http", "app/Mail", "app/Models", "app/Console", "database/factories", "database/migrations", "tests/Feature", "config/auth.ts"])
    rmSync(join(bare, folder), { recursive: true, force: true });

  const second = terminal();

  assert.equal(await upgrade([bare, "--dry-run"], second, env()), 0, second.text());
  assert.match(second.text(), /The none kit is gone from the starter/);
});

test("--kit and --with say what the project is made of, over a record or a guess", async () => {
  const path = await made("--kit=auth");
  const io = terminal();

  await upgrade([path, "--dry-run", "--kit=auth", "--with=realtime"], io, env());
  assert.match(io.text(), /auth \+ realtime, as said/);
  assert.match(io.text(), /Files the starter has and the project doesn't:[\s\S]*realtime/i);

  const bad = terminal();

  assert.equal(await upgrade([path, "--dry-run", "--with=magic"], bad, env()), 1);
  assert.match(bad.text(), /Unknown option: magic/);
});

test("it only moves forward, leaves what isn't a Coven project, and says when npm has a newer one than it knows of", async () => {
  const path = await made("--kit=auth");
  const io = terminal();

  assert.equal(await upgrade([path, "--no-install", "--to=0.1.0"], io, env()), 1);
  assert.match(io.text(), /older: this only moves forward/);

  const empty = mkdtempSync(join(tmpdir(), "coven-upgrade-empty-"));
  const none = terminal();

  assert.equal(await upgrade([empty], none, env()), 1);
  assert.match(none.text(), /There's no package.json/);

  writeFileSync(join(empty, "package.json"), JSON.stringify({ name: "x", dependencies: { express: "^5.0.0" } }));

  const other = terminal();

  assert.equal(await upgrade([empty], other, env()), 1);
  assert.match(other.text(), /isn't a Coven project/);

  const behind = terminal();

  assert.equal(await upgrade([path, "--dry-run"], behind, env({ latest: () => "9.10.0" })), 0);
  assert.match(behind.text(), /Coven 9\.10\.0 is out, and this installer is for 9\.9\.0.*npx @coven-js\/installer@latest upgrade/);
});

test("--keep leaves the starter it compared with, and says where", async () => {
  const path = await made("--kit=auth");
  const io = terminal();

  await upgrade([path, "--dry-run", "--keep"], io, env());

  const where = /The starter is in (\S+):/.exec(io.text())?.[1];

  assert.ok(where && existsSync(join(where, "bootstrap/app.ts")), io.text());
  rmSync(where, { recursive: true, force: true });
});
