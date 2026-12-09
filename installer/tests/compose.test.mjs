// Composing a project: which kits and options a choice means, the lines a patch adds at a marker (and only at one that's there once), the conditionals, a script that stays executable, and a
// whole project made into a folder — the skeleton with a kit and an option over it, named for the app.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { check, chosen, compose, conditionals, patched } from "../lib/compose.mjs";

const root = resolve(fileURLToPath(new URL("../..", import.meta.url)));

test("a choice is the starter kit, then the options in their own order; the kits that are gone are said to be", () => {
  assert.deepEqual(chosen({ kit: "auth" }), ["auth"]);
  assert.deepEqual(chosen({ options: ["files", "realtime"] }), ["auth", "realtime", "files"], "Auth is the kit unless another is said");
  assert.throws(() => chosen({ kit: "teams" }), /starter kit must be one of auth/);
  assert.throws(() => chosen({ kit: "none" }), /none kit is gone: Auth is the basic kit/);
  assert.throws(() => chosen({ kit: "organisations" }), /organisations kit is gone/);
  assert.throws(() => chosen({ kit: "auth", options: ["magic"] }), /Unknown option: magic/);
});

test("a patch goes in front of its marker, which stays for the next; a marker that isn't there once is an error", () => {
  assert.equal(patched("a\n  // @coven:x\nb", "f", "x", ["  one", "  two"]), "a\n  one\n  two\n  // @coven:x\nb");
  assert.equal(patched("// @coven:routes-auth\n// @coven:routes", "f", "routes", ["X"]), "// @coven:routes-auth\nX\n// @coven:routes", "routes is not routes-auth");
  assert.throws(() => patched("a", "f", "x", []), /found it 0 times/);
  assert.throws(() => patched("// @coven:x\n// @coven:x", "f", "x", []), /found it 2 times/);
});

test("conditionals keep or drop lines and words, nested, whatever comment marker the file uses", () => {
  const on = new Set(["auth"]);

  assert.equal(conditionals("a\n// {{#if auth}}\nb\n// {{#if realtime}}\nX\n// {{/if}}\nc\n// {{/if}}\n# {{#unless auth}}\nNO\n# {{/unless}}\nz", on), "a\nb\nc\nz");
  assert.equal(conditionals("One {{#if auth}}four{{/if}}{{#unless auth}}three{{/unless}} x{{#if realtime}} and /ws{{/if}}.", on), "One four x.");
  assert.throws(() => conditionals("{{#if x}}\na", on), /never closed/);
  assert.throws(() => conditionals("{{/if}}", on), /nothing to close/);
});

test("a project: the skeleton named for the app, the kit's files and patches, the option's, scripts executable, no repository's own folders, Coven asked for by version", () => {
  const target = mkdtempSync(join(tmpdir(), "coven-compose-"));
  const { applied, files } = compose({ skeleton: root, kits: join(root, "kits"), target, answers: { name: "North Star", slug: "north_star", kit: "auth", options: ["backups", "deployment"] }, frameworkRange: "^0.1.0" });
  const read = path => readFileSync(join(target, path), "utf8");

  assert.deepEqual(applied, ["auth", "backups", "deployment"]);
  assert.ok(files.includes("app/Models/User.ts") && files.includes("config/backup.ts") && files.includes("deploy/north_star-api.service"), "files from the kit, the option, and named for the slug");
  assert.ok(!files.some(path => path.startsWith("installer/") || path.startsWith("kits/") || path == "package-lock.json"), "the repository's own");
  assert.match(read("bootstrap/app.ts"), /AuthServiceProvider,\n\s+BackupServiceProvider,/s, "the providers, in order");
  assert.match(read("bootstrap/app.ts"), /StorageServiceProvider,\n/, "files are kept: the storage provider is registered for every project");
  assert.ok(files.includes("config/filesystems.ts") && existsSync(join(target, "storage/app/.gitkeep")), "the private disk's config and folder");
  assert.match(read("deploy/nginx.conf"), /client_max_body_size 21m;/, "nginx lets an upload through");
  assert.match(read("routes/console.ts"), /auth:clear-resets[\s\S]*backup:run/, "both scheduled tasks, one marker serving both");
  assert.match(read("config/app.ts"), /"North Star"/);
  assert.match(read("config/session.ts"), /north_star_session/);
  assert.match(read(".env.example"), /^BACKUP_KEEP=14$/m);
  assert.ok(!/coven_starter|Coven Starter|COVEN_STARTER/i.test(files.filter(path => /\.(ts|json|md|sh|service|conf|sql|example)$/.test(path)).map(read).join("\n")), "no sentinel left");
  assert.ok(!/\{\{#/.test(files.filter(path => /\.(ts|md|sh|service|conf|target|example)$/.test(path)).map(read).join("\n")), "no conditional left");
  assert.ok((statSync(join(target, "deploy/deploy.sh")).mode & 0o111) != 0, "deploy.sh stays executable");

  const manifest = JSON.parse(read("package.json"));

  assert.equal(manifest.name, "north_star");
  assert.equal(manifest.dependencies["@coven-js/coven"], "^0.1.0");
  assert.equal(manifest.devDependencies["@coven-js/testing"], "^0.1.0");
});

test("an option that needs a kit or option that isn't chosen is refused, saying which", () => {
  const kits = mkdtempSync(join(tmpdir(), "coven-kits-"));

  for(const [id, manifest] of [["auth", {}], ["realtime", { title: "Realtime", requires: ["teams"] }]]) {
    mkdirSync(join(kits, id));
    writeFileSync(join(kits, id, "kit.json"), JSON.stringify(manifest));
  }

  assert.throws(() => check({ kit: "auth", options: ["realtime"] }, kits), /Realtime needs teams/);
  assert.doesNotThrow(() => check({ kit: "auth" }, kits));
});

test("Deployment names the WebSocket server only when Realtime is chosen too", () => {
  const without = mkdtempSync(join(tmpdir(), "coven-compose-"));
  const withIt = mkdtempSync(join(tmpdir(), "coven-compose-"));

  compose({ skeleton: root, kits: join(root, "kits"), target: without, answers: { name: "X", slug: "x", kit: "auth", options: ["deployment"] }, frameworkRange: "^0.1.0" });
  compose({ skeleton: root, kits: join(root, "kits"), target: withIt, answers: { name: "X", slug: "x", kit: "auth", options: ["realtime", "deployment"] }, frameworkRange: "^0.1.0" });

  assert.doesNotMatch(readFileSync(join(without, "deploy/x.target"), "utf8"), /websockets/);
  assert.match(readFileSync(join(withIt, "deploy/x.target"), "utf8"), /x-websockets\.service/);
  assert.throws(() => statSync(join(without, "deploy/x-websockets.service")));
  assert.ok(statSync(join(withIt, "deploy/x-websockets.service")).isFile());
});

test("a `_gitignore` in the packed starter is a `.gitignore` in the project: npm leaves the dotted name out of what it packs", () => {
  const skeleton = mkdtempSync(join(tmpdir(), "coven-skeleton-"));
  const kits = mkdtempSync(join(tmpdir(), "coven-kits-"));
  const target = mkdtempSync(join(tmpdir(), "coven-compose-"));

  mkdirSync(join(skeleton, "nested"));
  writeFileSync(join(skeleton, "_gitignore"), "node_modules\n.env\n");
  writeFileSync(join(skeleton, "nested", "_gitignore"), "x\n");
  writeFileSync(join(skeleton, "package.json"), JSON.stringify({ name: "s", dependencies: {} }));
  mkdirSync(join(kits, "auth"));
  writeFileSync(join(kits, "auth", "kit.json"), "{}");
  compose({ skeleton, kits, target, answers: { name: "X", slug: "x", kit: "auth", options: [] }, frameworkRange: "^0.1.0" });

  assert.equal(readFileSync(join(target, ".gitignore"), "utf8"), "node_modules\n.env\n");
  assert.equal(readFileSync(join(target, "nested", ".gitignore"), "utf8"), "x\n");
});
