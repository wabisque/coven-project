// Publishes `@coven-js/installer`: `node scripts/publish.mjs` checks what would be sent and sends nothing; `--publish` publishes it, from a terminal where you're logged in (`npm login`), or from CI
// (`.github/workflows/ci.yml`: trusted publishing, OIDC, no token). A version npm has already is skipped, so a run can be repeated.
//
// It refuses to go on if the installer's version isn't the framework's (the installer's `versions.json` and changelog are the framework's at pack time, so they're released together), the framework's
// CHANGELOG.md has no dated entry for it, or the tarball lacks what `coven new` and `coven upgrade` need (the starter, the kits, the changelog) or holds a key, or a test of the installer's own (the starter's and kits' tests are what it makes).
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const publish = process.argv.includes("--publish");
const run = (command, args, options = {}) => spawnSync(command, args, { cwd: here, encoding: "utf8", shell: process.platform == "win32", ...options });
const problems = [];
const manifest = JSON.parse(readFileSync(join(here, "package.json"), "utf8"));
const framework = resolve(here, "..", "..", "coven-framework");
const frameworkVersion = process.env.COVEN_VERSION ?? (existsSync(join(framework, "packages", "coven", "package.json")) ? JSON.parse(readFileSync(join(framework, "packages", "coven", "package.json"), "utf8")).version : null);

if(!frameworkVersion)
  problems.push("The framework's version isn't known: put coven-framework beside coven-project, or set COVEN_VERSION.");
else if(frameworkVersion != manifest.version)
  problems.push(`The installer is at ${manifest.version} and the framework at ${frameworkVersion}: they're released together (\`npm run release\` in the framework sets both).`);

const changelog = join(framework, "CHANGELOG.md");

if(existsSync(changelog) && !new RegExp(`^## \\[${manifest.version.replaceAll(".", "\\.")}\\] - \\d{4}-\\d{2}-\\d{2}$`, "m").test(readFileSync(changelog, "utf8")))
  problems.push(`The framework's CHANGELOG.md has no dated entry for ${manifest.version}.`);

if(manifest.publishConfig?.access != "public" || manifest.license != "MIT" || !existsSync(join(here, "LICENSE")))
  problems.push("The installer needs publishConfig.access \"public\", \"license\": \"MIT\" and a LICENSE file.");

// What would be packed: prepack's copy of the starter, the kits, the version and the changelog (run here, so its words stay out of npm's JSON), then npm's own list.
const prepared = run(process.execPath, ["scripts/prepack.mjs"]);
const packed = prepared.status === 0 ? run("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"]) : prepared;
let paths = [];

if(packed.status !== 0)
  problems.push(`packing failed: ${(packed.stderr.trim() || packed.stdout.trim()).split("\n").at(-1)}`);
else {
  const parsed = JSON.parse(packed.stdout);

  paths = (Array.isArray(parsed) ? parsed[0] : Object.values(parsed)[0]).files.map(file => file.path);

  for(const needed of ["bin/coven.mjs", "lib/new.mjs", "lib/compose.mjs", "lib/upgrade.mjs", "lib/prompts.mjs", "versions.json", "CHANGELOG.md", "template/package.json", "kits/auth/kit.json"])
    if(!paths.includes(needed))
      problems.push(`The tarball lacks ${needed}.`);

  const bad = paths.filter(path => /(^|\/)\.env$|\.(pem|key|p12)$/.test(path) || (/\.test\.(mjs|ts)$/.test(path) && !/^(template|kits)\//.test(path)));

  if(bad.length)
    problems.push(`The tarball would hold ${bad.slice(0, 3).join(", ")}.`);
}

// prepack's work is taken away again, so the repository holds one copy.
run(process.execPath, ["scripts/prepack.mjs", "--clean"]);

console.log(`${manifest.name}@${manifest.version}: ${paths.length} files, for Coven ${frameworkVersion ?? "?"}`);

if(problems.length) {
  console.error(`\n${problems.length} problem${problems.length == 1 ? "" : "s"}:\n${problems.map(problem => `  - ${problem}`).join("\n")}`);
  process.exit(1);
}

if(!publish) {
  console.log("\nNothing was published (a dry run). To publish: node scripts/publish.mjs --publish");
  process.exit(0);
}

const spec = `${manifest.name}@${manifest.version}`;
const there = run("npm", ["view", spec, "version"]);

if(there.status === 0 && there.stdout.trim() == manifest.version) {
  console.log(`skip ${spec} (already published)`);
  process.exit(0);
}

// Under a workflow npm trusts (OIDC) there's no login to look for; anywhere else, someone has to be signed in.
const trusted = Boolean(process.env.ACTIONS_ID_TOKEN_REQUEST_URL) && !process.env.NODE_AUTH_TOKEN;

if(!trusted && run("npm", ["whoami"]).status !== 0) {
  console.error("You're not logged in to npm: run `npm login` (or set NODE_AUTH_TOKEN), then this again.");
  process.exit(1);
}

console.log(`publish ${spec}`);
process.exit(spawnSync("npm", ["publish", "--access", "public"], { cwd: here, stdio: "inherit", shell: process.platform == "win32" }).status ?? 1);
