// `coven upgrade [folder]`: moves an existing project to a newer Coven. It points every `@coven-js/*` dependency at the version, installs, typechecks, then says what to look at: the changelog's entries
// between the versions that change something an app may rely on (Changed, Removed, Security, and any `### Upgrading`), and how the project differs from the starter this installer would make with the
// same kit and options — files it lacks, `.env` keys, scripts, and the wiring files (`bootstrap/`, `config/`, `server.ts`…) that differ. It never edits a file of the project but its package.json.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { check, compose, KITS, OPTIONS, RETIRED, walk } from "./compose.mjs";
import { here, kitsFolder, packed, skeleton, slugOf, titleOf } from "./new.mjs";

const dim = text => `\x1b[2m${text}\x1b[22m`;
const bold = text => `\x1b[1m${text}\x1b[22m`;

export const USAGE = `Usage: coven upgrade [folder] [options]

  [folder]         the project (the current folder, unless said)
  --to=<version>   the Coven version to move to (the one this installer was made for, unless said)
  --dry-run        change nothing: say what an upgrade would bump and what to look at
  --no-install     don't run npm install
  --no-check       don't run the project's typecheck script
  --kit=<kit>      the starter kit the project was made with, if it isn't recorded in package.json
  --with=<list>    its options (realtime, backups, files, deployment), if they aren't
  --keep           keep the starter this was compared with, and say where it is

It changes the project's package.json (its @coven-js/* ranges) and nothing else; the rest is what it tells you.`;

const NUMBERS = /^v?(\d+)\.(\d+)\.(\d+)/;

// -1, 0 or 1; a version that isn't x.y.z compares as 0.0.0.
export function compareVersions(a, b) {
  const left = (NUMBERS.exec(a) ?? [, 0, 0, 0]).slice(1).map(Number);
  const right = (NUMBERS.exec(b) ?? [, 0, 0, 0]).slice(1).map(Number);

  for(let index = 0; index < 3; index++)
    if(left[index] !== right[index])
      return left[index] < right[index] ? -1 : 1;

  return 0;
}

// The changelog's releases, newest first: [{ version, sections: { Changed: ["…"], … } }]. A bullet runs on over the lines indented under it; `[Unreleased]` isn't a release.
export function releases(changelog) {
  const found = [];
  let release = null;
  let section = null;

  for(const line of changelog.split("\n")) {
    const heading = /^## \[([^\]]+)\]/.exec(line);

    if(heading) {
      release = NUMBERS.test(heading[1]) ? { version: heading[1], sections: {} } : null;
      section = null;

      if(release)
        found.push(release);
    } else if(release && /^### /.test(line)) {
      section = line.slice(4).trim();
      release.sections[section] ??= [];
    } else if(release && section && /^- /.test(line))
      release.sections[section].push(line.slice(2).trim());
    else if(release && section && /^\s+\S/.test(line) && release.sections[section].length)
      release.sections[section][release.sections[section].length - 1] += ` ${line.trim()}`;
  }

  return found;
}

// The sections of a release an app's author reads before upgrading; Added and Fixed they don't.
const NOTEWORTHY = ["Upgrading", "Changed", "Removed", "Deprecated", "Security"];

// What the releases after `from`, up to `to`, say that matters: [{ version, section, text }], newest release first, "Upgrading" before the rest.
export function noteworthy(changelog, from, to) {
  return releases(changelog)
    .filter(release => compareVersions(release.version, from) > 0 && compareVersions(release.version, to) <= 0)
    .flatMap(release => NOTEWORTHY.flatMap(section => (release.sections[section] ?? []).map(text => ({ version: release.version, section, text }))));
}

// The version of Coven a project has: what's installed, or else what package.json asks for.
export function currentVersion(folder, manifest) {
  const installed = join(folder, "node_modules", "@coven-js", "coven", "package.json");

  if(existsSync(installed))
    try {
      return JSON.parse(readFileSync(installed, "utf8")).version;
    } catch {
      // A damaged install: package.json's range will do.
    }

  for(const section of ["dependencies", "devDependencies"])
    for(const [name, range] of Object.entries(manifest[section] ?? {}))
      if(name.startsWith("@coven-js/") && NUMBERS.test(String(range).replace(/^[\^~=<>\s]+/, "")))
        return String(range).replace(/^[\^~=<>\s]+/, "");

  return null;
}

const covenDependencies = manifest => ["dependencies", "devDependencies"].flatMap(section => Object.keys(manifest[section] ?? {}).filter(name => name.startsWith("@coven-js/")).map(name => [section, name]));

// Points each @coven-js/* range at ^version; a `file:` (or any path or link) one is the author's own, and left. Returns { bumped, left }.
export function bump(manifest, version) {
  const bumped = [];
  const left = [];

  for(const [section, name] of covenDependencies(manifest)) {
    const range = String(manifest[section][name]);

    if(/^(file|link|git|github|https?):/.test(range) || range.startsWith(".") || range.startsWith("/"))
      left.push(`${name} (${range})`);
    else if(range !== `^${version}`) {
      manifest[section][name] = `^${version}`;
      bumped.push(name);
    }
  }

  return { bumped, left };
}

// A text as compared: the same whatever its line endings and trailing blank lines.
const normal = text => text.replace(/\r\n/g, "\n").replace(/\s+$/, "");

// What the project has been made of: package.json's record, else what its files say. Returns { kit, options, how }, `how` being "recorded", "said" or "worked out".
export function kitOf({ folder, manifest, flags = {}, skeleton: skeletonFolder = skeleton, kits = kitsFolder, slug }) {
  if(typeof flags.kit == "string" || typeof flags.with == "string") {
    const recorded = manifest.coven ?? {};

    return { kit: typeof flags.kit == "string" ? flags.kit : recorded.kit ?? KITS[0], options: typeof flags.with == "string" ? flags.with.split(",").map(word => word.trim()).filter(Boolean) : recorded.with ?? [], how: "said" };
  }

  if(manifest.coven && (KITS.includes(manifest.coven.kit) || manifest.coven.kit in RETIRED))
    return { kit: manifest.coven.kit, options: manifest.coven.with ?? [], how: "recorded" };

  // What a kit or option has that neither the skeleton nor a kit before it does: if the project has half of it or more, it was made with it.
  const own = new Set(walk(skeletonFolder).map(file => relative(skeletonFolder, file)));
  const has = [];
  const taken = new Set(own);

  for(const id of [...KITS, ...OPTIONS]) {
    const files = existsSync(join(kits, id, "files")) ? walk(join(kits, id, "files")).map(file => relative(join(kits, id, "files"), file).replaceAll("coven_starter", slug)) : [];
    const distinct = files.filter(file => !taken.has(file) && !file.endsWith(".gitkeep"));

    files.forEach(file => taken.add(file));

    if(distinct.length && distinct.filter(file => existsSync(join(folder, file))).length * 2 >= distinct.length)
      has.push(id);
  }

  // A project without the Auth kit's files was made with the "none" kit, which is gone; one with an Organisations' files can't be told from Auth now, and is compared as Auth.
  const kit = has.includes("auth") ? "auth" : "none";

  return { kit, options: OPTIONS.filter(option => has.includes(option)), how: "worked out" };
}

// The `.env` keys a text sets.
const keysOf = text => new Set([...text.matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].map(match => match[1]));

// The wiring files a starter's change reaches an app by: what the project's own code is built on, not what it's built.
const WIRING = path => /^(bootstrap|config)\//.test(path) || ["server.ts", "coven.ts", "dev.ts", "tsconfig.json"].includes(path);

// What a project lacks of the starter composed in `starter`: { missing, differing: [{ path, lines }], env, scripts, imports, dependencies }.
export function drift({ folder, starter, manifest }) {
  const missing = [];
  const differing = [];

  for(const file of walk(starter).map(path => relative(starter, path)).sort()) {
    if(["package.json", "README.md"].includes(file) || file.startsWith(".env") && file != ".env.example" || file.endsWith(".gitkeep") || file.endsWith(".DS_Store"))
      continue;

    const there = join(folder, file);

    if(!existsSync(there)) {
      if(file != ".env.example")
        missing.push(file);

      continue;
    }

    if(!WIRING(file))
      continue;

    const mine = normal(readFileSync(there, "utf8")).split("\n");
    const theirs = normal(readFileSync(join(starter, file), "utf8")).split("\n");
    const own = new Set(mine.map(line => line.trim()));
    const lines = theirs.filter(line => line.trim() && !own.has(line.trim()));

    if(lines.length)
      differing.push({ path: file, lines: lines.map(line => line.trim()) });
  }

  const made = JSON.parse(readFileSync(join(starter, "package.json"), "utf8"));
  const absent = (wanted, have) => Object.keys(wanted ?? {}).filter(name => !(name in (have ?? {})));
  const envFile = ["", ".example"].map(suffix => join(folder, `.env${suffix}`)).find(existsSync);
  const have = envFile ? keysOf(readFileSync(envFile, "utf8")) : new Set();
  const dependencies = { ...made.dependencies, ...made.devDependencies };
  const own = { ...manifest.dependencies, ...manifest.devDependencies };

  return {
    missing,
    differing,
    env: envFile ? [...keysOf(readFileSync(join(starter, ".env.example"), "utf8"))].filter(key => !have.has(key)) : [],
    scripts: absent(made.scripts, manifest.scripts),
    imports: absent(made.imports, manifest.imports),
    dependencies: absent(dependencies, own).filter(name => !name.startsWith("@coven-js/"))
  };
}

// `npm view`'s answer for the newest version of Coven on the registry, or null (offline, or npm isn't there).
function registryVersion() {
  const done = spawnSync("npm", ["view", "@coven-js/coven", "version"], { encoding: "utf8", timeout: 8000, shell: process.platform == "win32" });

  return done.status === 0 && NUMBERS.test(done.stdout.trim()) ? done.stdout.trim() : null;
}

// The changelog this installer carries: packed beside it, or the framework's in the folder beside the starter's repository.
function ownChangelog() {
  const path = packed ? join(here, "CHANGELOG.md") : resolve(here, "..", "..", "coven-framework", "CHANGELOG.md");

  return existsSync(path) ? readFileSync(path, "utf8") : "";
}

// The version of Coven this installer's starter asks for.
function ownVersion() {
  return packed ? JSON.parse(readFileSync(join(here, "versions.json"), "utf8")).coven : JSON.parse(readFileSync(resolve(here, "..", "..", "coven-framework", "packages", "coven", "package.json"), "utf8")).version;
}

function parse(argv) {
  const flags = {};
  const words = [];

  for(const arg of argv)
    if(arg.startsWith("--")) {
      const [key, ...rest] = arg.slice(2).split("=");

      flags[key] = rest.length ? rest.join("=") : true;
    } else
      words.push(arg);

  return { flags, words };
}

const list = (rows, limit = 12) => rows.length > limit ? [...rows.slice(0, limit), `… and ${rows.length - limit} more`] : rows;

// Runs `coven upgrade`. `io`: { output }; `env` replaces what's looked up on the machine (a test says them): { skeleton, kits, changelog, version, latest, cwd }. The answer is the exit code.
export async function run(argv, io = {}, env = {}) {
  const output = io.output ?? process.stdout;
  const say = line => output.write(`${line}\n`);
  const { flags, words } = parse(argv);

  if(flags.help || flags.h) {
    say(USAGE);

    return 0;
  }

  const folder = resolve(env.cwd ?? process.cwd(), words[0] ?? ".");
  const manifestPath = join(folder, "package.json");

  if(!existsSync(manifestPath)) {
    say(`There's no package.json in ${folder}: run this in a Coven project, or give its folder.`);

    return 1;
  }

  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));

  if(!covenDependencies(manifest).length) {
    say(`${folder} doesn't depend on any @coven-js package, so it isn't a Coven project this can upgrade.`);

    return 1;
  }

  const from = currentVersion(folder, manifest);
  const own = env.version ?? ownVersion();
  const to = typeof flags.to == "string" ? flags.to.replace(/^v/, "") : own;

  if(!NUMBERS.test(to)) {
    say(`--to is a version like ${own}; "${flags.to}" isn't.`);

    return 1;
  }

  if(from && compareVersions(to, from) < 0) {
    say(`The project has Coven ${from}, and ${to} is older: this only moves forward. (Run npm install @coven-js/coven@${to} yourself to go back.)`);

    return 1;
  }

  say(`\n ${bold("Coven upgrade")} ${dim(`— ${manifest.name ?? folder}: ${from ?? "?"} → ${to}`)}\n`);

  // Newer than this installer knows of?
  const latest = (env.latest ?? registryVersion)();

  if(latest && compareVersions(latest, to) > 0 && typeof flags.to != "string")
    say(` ${bold("Note:")} Coven ${latest} is out, and this installer is for ${to}. For ${latest}: ${dim("npx @coven-js/installer@latest upgrade")}\n`);

  let failed = false;
  const dry = Boolean(flags["dry-run"]);
  const { bumped, left } = bump(manifest, to);

  // 1. The dependencies.
  if(bumped.length) {
    say(` ${dry ? "Would point" : "Pointed"} ${bumped.join(", ")} at ^${to}.`);

    if(!dry)
      writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  } else
    say(` Its @coven-js dependencies already ask for ^${to}.`);

  for(const note of left)
    say(` ${dim("•")} ${note} is a path or a link, so it's yours to keep up to date.`);

  // 2. Install and typecheck.
  if(!dry && !flags["no-install"]) {
    say(dim("\n Installing (npm install)…\n"));

    const done = spawnSync("npm", ["install", "--no-audit", "--no-fund"], { cwd: folder, stdio: ["ignore", "inherit", "inherit"], shell: process.platform == "win32" });

    if(done.status !== 0) {
      failed = true;
      say("\n npm install failed; fix what it said, then run it again.");
    } else if(!flags["no-check"] && manifest.scripts?.typecheck) {
      say(dim("\n Typechecking (npm run typecheck)…\n"));

      const checked = spawnSync("npm", ["run", "typecheck", "--silent"], { cwd: folder, stdio: ["ignore", "inherit", "inherit"], shell: process.platform == "win32" });

      if(checked.status !== 0) {
        failed = true;
        say("\n The typecheck failed: what it printed is what the new Coven needs changed in the project (the changelog below may say why).");
      } else
        say(" It typechecks.");
    }
  }

  // 3. The changelog.
  const changelog = env.changelog ?? ownChangelog();
  const notes = from ? noteworthy(changelog, from, to) : [];

  say(`\n ${bold(`What changed, ${from ?? "?"} → ${to}`)}`);

  if(!from)
    say(" The project's current version isn't known, so there's nothing to compare: read CHANGELOG.md in the framework's repository.");
  else if(!notes.length)
    say(" Nothing in the changelog asks for a change to an app.");

  for(const note of notes)
    say(`\n  ${dim(`${note.version} ${note.section}`)}\n  ${note.text.replace(/\*\*/g, "")}`);

  // 4. The starter it came from.
  const slug = typeof manifest.name == "string" && manifest.name ? manifest.name : slugOf(folder.split("/").at(-1));
  const kitsDir = env.kits ?? kitsFolder;
  const skeletonDir = env.skeleton ?? skeleton;
  const made = kitOf({ folder, manifest, flags, skeleton: skeletonDir, kits: kitsDir, slug });

  if(made.kit in RETIRED) {
    say(`\n The ${made.kit} kit is gone from the starter (${RETIRED[made.kit]}), so there is no starter this project can be compared with: the packages and the changelog above are all there is to check.`);

    return 0;
  }

  try {
    check({ kit: made.kit, options: made.options }, kitsDir);
  } catch(error) {
    say(`\n The starter can't be worked out: ${error.message} Say --kit=<kit> and --with=<options>.`);

    return 1;
  }

  const envText = existsSync(join(folder, ".env")) ? readFileSync(join(folder, ".env"), "utf8") : "";
  const name = manifest.coven?.name ?? /^APP_NAME="?([^"\n]*)"?\s*$/m.exec(envText)?.[1] ?? titleOf(slug);
  const starter = mkdtempSync(join(tmpdir(), "coven-upgrade-"));

  try {
    compose({ skeleton: skeletonDir, kits: kitsDir, target: starter, answers: { name, slug, kit: made.kit, options: made.options }, frameworkRange: `^${to}` });

    const found = drift({ folder, starter, manifest });
    const lines = [];

    if(found.missing.length)
      lines.push(`  Files the starter has and the project doesn't:`, ...list(found.missing).map(file => `    ${file}`));

    if(found.differing.length)
      lines.push(`  Wiring files with lines the starter has and the project doesn't ${dim("(yours may be on purpose)")}:`, ...list(found.differing, 10).flatMap(({ path, lines: rows }) => [`    ${path}`, ...rows.slice(0, 3).map(row => dim(`      ${row.slice(0, 110)}`)), ...(rows.length > 3 ? [dim(`      … ${rows.length - 3} more`)] : [])]));

    if(found.env.length)
      lines.push(`  Keys the starter's .env.example has and the project's .env doesn't: ${found.env.join(", ")}`);

    if(found.scripts.length)
      lines.push(`  package.json scripts the starter has: ${found.scripts.join(", ")}`);

    if(found.imports.length)
      lines.push(`  package.json "imports" the starter has: ${found.imports.join(", ")}`);

    if(found.dependencies.length)
      lines.push(`  Packages the starter depends on and the project doesn't: ${found.dependencies.join(", ")}`);

    say(`\n ${bold("Against the starter")} ${dim(`— ${made.kit}${made.options.length ? ` + ${made.options.join(", ")}` : ""}, ${made.how === "recorded" ? "recorded in package.json" : made.how === "said" ? "as said" : "worked out from its files; --kit and --with say it"}`)}`);
    say(lines.length ? lines.join("\n") : "  Nothing: it has what the starter has.");

    if(flags.keep)
      say(`\n The starter is in ${starter}: compare it with the project (\`diff -ru ${starter} .\`).`);
  } finally {
    if(!flags.keep)
      rmSync(starter, { recursive: true, force: true });
  }

  say(`\n ${failed ? "Not finished: see above." : dry ? "That was a dry run: nothing was changed." : "Done."}${failed || dry ? "" : ` Run the project's tests${existsSync(join(folder, ".git")) ? ", and commit package.json and the lock file" : ""}.`}\n`);

  return failed ? 1 : 0;
}
