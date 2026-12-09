// `coven add <option> [folder]`: adds an option (realtime, backups, files, deployment) to a project that was made without it. It works out what the option is by composing the starter twice, with the
// project's own kit and options and with the new one besides, and giving the project the difference: the files the option adds that the project hasn't, its lines at the markers (`@coven:providers`…)
// in the wiring files, its `.env` keys, and the scripts and packages package.json lacks. It never replaces a file the project has: what it can't do it says, with the lines to add by hand.
// Adding an option to a project nobody has changed gives the files `coven new --with=<option>` makes.
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { check, compose, OPTIONS, patched, RETIRED, walk } from "./compose.mjs";
import { kitsFolder, skeleton, slugOf, titleOf } from "./new.mjs";
import { currentVersion, kitOf } from "./upgrade.mjs";

const dim = text => `\x1b[2m${text}\x1b[22m`;
const bold = text => `\x1b[1m${text}\x1b[22m`;

export const USAGE = `Usage: coven add <option>[,<option>…] [folder] [options]

  <option>        what to add: ${OPTIONS.join(", ")}
  [folder]        the project (the current folder, unless said)
  --dry-run       change nothing: say what would be added
  --no-install    don't run npm install when packages are added
  --no-check      don't run the project's typecheck script

It adds the option's files the project doesn't have, its lines at the starter's markers in the wiring files, its .env keys, and the scripts and packages it needs. It never replaces a file the project
has: a file of the same name, or a marker it can't find, is said, with what to add by hand. Needs the project's kit and options in package.json ("coven"), as \`coven new\` writes them.`;

// What the files the starter makes of a project's own say a patch or an entry needs: it applies when its kit is chosen (the base kit always is) and the kit or option it names, if it names one.
const active = (id, entry, on) => (id == "base" || on.has(id)) && (!entry.if || on.has(entry.if));

const NOT_COMPARED = path => ["package.json", "README.md"].includes(path) || /(^|\/)\.env/.test(path) || path.endsWith(".DS_Store");

// Whether `lines` stand directly in front of the marker `@coven:<marker>` already: put in by hand, or by an earlier `coven add`. Only there: `BackupServiceProvider,` as an import and as a provider is one line to a file's text.
function standing(text, marker, lines) {
  const rows = text.split("\n");
  const found = new RegExp(`@coven:${marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`);
  const at = rows.findIndex(row => found.test(row));
  const wanted = lines.map(line => line.trim());

  return at >= wanted.length && rows.slice(at - wanted.length, at).every((row, index) => row.trim() == wanted[index]);
}

const nonBlank = text => text.split("\n").map(line => line.trim()).filter(Boolean);

const list = (rows, limit = 12) => rows.length > limit ? [...rows.slice(0, limit), `… and ${rows.length - limit} more`] : rows;

// Adds `KEY=value` (with its comment above) to an env file's text, unless the file sets the key already: what's there is the project's.
function withEnv(text, entry) {
  if(new RegExp(`^${entry.key}=`, "m").test(text))
    return text;

  const comment = entry.comment ? `\n${entry.comment.split("\n").map(row => `# ${row}`).join("\n")}\n` : "\n";

  return `${text.replace(/\n*$/, "\n")}${comment}${entry.key}=${entry.value}\n`;
}

// The range a new @coven-js package is asked for: the project's own for @coven-js/coven, unless that is a path or a link, which only fits the package it points at.
function rangeFor(manifest, version) {
  const range = String(manifest.dependencies?.["@coven-js/coven"] ?? "");

  return range && !/^(file|link|git|github|https?):|^[./]/.test(range) ? range : `^${version}`;
}

// Runs `coven add`. `io`: { output }; `env`: { skeleton, kits, cwd } replace what's looked up on the machine (a test says them). The answer is the exit code.
export async function run(argv, io = {}, env = {}) {
  const output = io.output ?? process.stdout;
  const say = line => output.write(`${line}\n`);
  const flags = {};
  const words = [];

  for(const arg of argv)
    if(arg.startsWith("--")) {
      const [key, ...rest] = arg.slice(2).split("=");

      flags[key] = rest.length ? rest.join("=") : true;
    } else
      words.push(arg);

  if(flags.help || flags.h) {
    say(USAGE);

    return 0;
  }

  if(!words.length) {
    say(USAGE);

    return 1;
  }

  const wanted = [...new Set(words[0].split(",").map(word => word.trim()).filter(Boolean))];
  const unknown = wanted.filter(option => !OPTIONS.includes(option));

  if(unknown.length || !wanted.length) {
    say(`${unknown.length ? `Unknown option${unknown.length == 1 ? "" : "s"}: ${unknown.join(", ")}. ` : ""}The options are ${OPTIONS.join(", ")}.`);

    return 1;
  }

  const folder = resolve(env.cwd ?? process.cwd(), words[1] ?? ".");
  const manifestPath = join(folder, "package.json");

  if(!existsSync(manifestPath)) {
    say(`There's no package.json in ${folder}: run this in a Coven project, or give its folder.`);

    return 1;
  }

  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));

  if(!["dependencies", "devDependencies"].some(section => Object.keys(manifest[section] ?? {}).some(name => name.startsWith("@coven-js/")))) {
    say(`${folder} doesn't depend on any @coven-js package, so it isn't a Coven project this can add to.`);

    return 1;
  }

  const kitsDir = env.kits ?? kitsFolder;
  const skeletonDir = env.skeleton ?? skeleton;
  const slug = typeof manifest.name == "string" && manifest.name ? manifest.name : slugOf(folder.split("/").at(-1));
  const made = kitOf({ folder, manifest, skeleton: skeletonDir, kits: kitsDir, slug });

  if(made.kit in RETIRED) {
    say(`The project was made with the ${made.kit} kit, which is gone from the starter (${RETIRED[made.kit]}), so there is no starter to work out what an option adds to it.`);

    return 1;
  }

  const have = new Set(made.options);
  const already = wanted.filter(option => have.has(option));
  const adding = wanted.filter(option => !have.has(option));

  if(!adding.length) {
    say(`The project has ${already.join(" and ")} already${made.how === "recorded" ? "" : ` ${dim(`(${made.how}: package.json doesn't record what it was made with)`)}`}.`);

    return 0;
  }

  const before = made.options;
  const after = OPTIONS.filter(option => have.has(option) || adding.includes(option));

  try {
    check({ kit: made.kit, options: after }, kitsDir);
  } catch(error) {
    say(error.message);

    return 1;
  }

  const from = currentVersion(folder, manifest) ?? "0.0.0";
  const envText = existsSync(join(folder, ".env")) ? readFileSync(join(folder, ".env"), "utf8") : "";
  const name = manifest.coven?.name ?? /^APP_NAME="?([^"\n]*)"?\s*$/m.exec(envText)?.[1] ?? titleOf(slug);
  const frameworkRange = rangeFor(manifest, from);
  const names = text => text.replaceAll("Coven Starter", name).replaceAll("coven_starter", slug).replaceAll("COVEN_STARTER", slug.toUpperCase());
  const dry = Boolean(flags["dry-run"]);
  const scratch = mkdtempSync(join(tmpdir(), "coven-add-"));

  say(`\n ${bold("Coven add")} ${dim(`— ${adding.join(", ")} to ${manifest.name ?? folder}`)}\n`);

  try {
    const [without, withIt] = [before, after].map((options, index) => {
      const target = join(scratch, index ? "after" : "before");

      compose({ skeleton: skeletonDir, kits: kitsDir, target, answers: { name, slug, kit: made.kit, options }, frameworkRange });

      return target;
    });

    const filesOf = target => new Map(walk(target).map(file => [relative(target, file), file]));
    const older = filesOf(without);
    const newer = filesOf(withIt);
    const on = [new Set([made.kit, ...before]), new Set([made.kit, ...after])];
    const ids = [...(existsSync(join(kitsDir, "base")) ? ["base"] : []), made.kit, ...after];
    const kitManifests = new Map(ids.map(id => [id, JSON.parse(readFileSync(join(kitsDir, id, "kit.json"), "utf8"))]));
    const edits = new Map();
    const read = path => edits.get(path) ?? (existsSync(join(folder, path)) ? readFileSync(join(folder, path), "utf8") : null);

    // 1. Files the option adds. One the project has is the project's: said, not replaced.
    const added = [];
    const conflicts = [];

    for(const [path, source] of newer) {
      if(older.has(path) || NOT_COMPARED(path))
        continue;

      const there = join(folder, path);

      if(!existsSync(there))
        added.push(path);
      else if(!readFileSync(there).equals(readFileSync(source)))
        conflicts.push(path);
    }

    // 2. Lines at the markers.
    const patchedFiles = [];
    const byHand = [];

    for(const id of ids)
      for(const patch of (kitManifests.get(id).patches ?? []).filter(each => active(id, each, on[1]) && !active(id, each, on[0]))) {
        const text = read(patch.file);
        const lines = patch.insert.map(names);

        if(text === null) {
          byHand.push({ file: patch.file, why: "isn't in the project", lines });

          continue;
        }

        if(standing(text, patch.marker, lines))
          continue;

        try {
          edits.set(patch.file, patched(text, patch.file, patch.marker, lines));
          patchedFiles.push(patch.file);
        } catch {
          byHand.push({ file: patch.file, why: `has no single @coven:${patch.marker} marker`, lines });
        }
      }

    // 3. `.env` keys: the project's own values stay.
    const keys = [];

    for(const id of ids)
      for(const entry of (kitManifests.get(id).env ?? []).filter(each => active(id, each, on[1]) && !active(id, each, on[0]))) {
        const sites = [".env.example", ".env"].filter(file => read(file) !== null);

        for(const file of sites) {
          const text = read(file);
          const next = withEnv(text, entry);

          if(next !== text)
            edits.set(file, next);
        }

        keys.push(entry.key);
      }

    for(const id of ids)
      for(const entry of kitManifests.get(id).envTesting ?? [])
        if(read(".env.testing") !== null && !new RegExp(`^${entry.key}=`, "m").test(read(".env.testing")))
          edits.set(".env.testing", `${read(".env.testing").replace(/\n*$/, "\n")}${entry.key}=${entry.value}\n`);

    // 4. package.json: what the option's starter has and the one without it doesn't, and the project doesn't either.
    const starterOf = target => JSON.parse(readFileSync(join(target, "package.json"), "utf8"));
    const [oldPackage, newPackage] = [without, withIt].map(starterOf);
    const packages = [];
    let installable = false;
    const bumped = JSON.parse(JSON.stringify(manifest));

    for(const section of ["scripts", "imports", "dependencies", "devDependencies"])
      for(const [key, value] of Object.entries(newPackage[section] ?? {}))
        if(!(key in (oldPackage[section] ?? {})) && !(key in (bumped[section] ?? {}))) {
          bumped[section] ??= {};
          bumped[section][key] = value;

          installable ||= section == "dependencies" || section == "devDependencies";
          packages.push(section == "dependencies" || section == "devDependencies" ? key : `${section}.${key}`);
        }

    bumped.coven = { ...(manifest.coven ?? { starter: from, kit: made.kit, name }), with: after };

    // 5. The option's lines in files the project has, which no marker gave: its own to merge.
    const differing = [];

    for(const [path, source] of newer) {
      if(!older.has(path) || NOT_COMPARED(path) || path.endsWith(".gitkeep"))
        continue;

      const was = new Set(nonBlank(readFileSync(older.get(path), "utf8")));
      const mine = read(path);

      if(mine === null)
        continue;

      const has = new Set(nonBlank(mine));
      const lines = nonBlank(readFileSync(source, "utf8")).filter(line => !was.has(line) && !has.has(line));

      if(lines.length)
        differing.push({ path, lines });
    }

    // What it says.
    const sections = [];

    if(added.length)
      sections.push(` ${dry ? "Would add" : "Added"} ${added.length} file${added.length == 1 ? "" : "s"}:`, ...list(added).map(file => `   ${file}`));

    if(patchedFiles.length)
      sections.push(` ${dry ? "Would add" : "Added"} the option's lines at the markers in ${[...new Set(patchedFiles)].join(", ")}.`);

    if(keys.length)
      sections.push(` ${dry ? "Would add" : "Added"} to .env.example${existsSync(join(folder, ".env")) ? " and .env" : ""}: ${keys.join(", ")}.`);

    if(packages.length)
      sections.push(` ${dry ? "Would add" : "Added"} to package.json: ${packages.join(", ")}.`);

    if(!sections.length)
      sections.push(" Nothing to add: the project has what the option brings.");

    say(sections.join("\n"));

    if(conflicts.length)
      say(`\n ${bold("Left alone")}, the project has files of these names that differ from the option's ${dim("(compare them with what `coven new --with=" + adding.join(",") + "` makes)")}:\n${list(conflicts).map(file => `   ${file}`).join("\n")}`);

    for(const { file, why, lines } of byHand)
      say(`\n ${bold("By hand")}: ${file} ${why}. The option adds:\n${lines.filter(line => line.trim()).map(line => `   ${line}`).join("\n")}`);

    for(const { path, lines } of list(differing, 8))
      say(`\n ${bold("Also")} in the starter's ${path} with this option, and not in the project's ${dim("(yours may be on purpose)")}:\n${list(lines, 6).map(line => `   ${line}`).join("\n")}`);

    if(dry) {
      say("\n That was a dry run: nothing was changed.\n");

      return 0;
    }

    // Writing.
    for(const path of added) {
      const to = join(folder, path);

      mkdirSync(dirname(to), { recursive: true });
      copyFileSync(newer.get(path), to);
      chmodSync(to, statSync(newer.get(path)).mode & 0o777);
    }

    for(const [path, text] of edits)
      writeFileSync(join(folder, path), text);

    writeFileSync(manifestPath, `${JSON.stringify(bumped, null, 2)}\n`);

    // Installing what it needs, and checking the project still compiles.
    let failed = false;

    if(installable && !flags["no-install"]) {
      say(dim("\n Installing (npm install)…\n"));

      failed = spawnSync("npm", ["install", "--no-audit", "--no-fund"], { cwd: folder, stdio: ["ignore", "inherit", "inherit"], shell: process.platform == "win32" }).status !== 0;

      if(failed)
        say("\n npm install failed; fix what it said, then run it again in the folder.");
    }

    if(!failed && !flags["no-check"] && !flags["no-install"] && bumped.scripts?.typecheck && existsSync(join(folder, "node_modules"))) {
      say(dim("\n Typechecking (npm run typecheck)…\n"));

      if(spawnSync("npm", ["run", "typecheck", "--silent"], { cwd: folder, stdio: ["ignore", "inherit", "inherit"], shell: process.platform == "win32" }).status !== 0) {
        failed = true;
        say("\n The typecheck failed: what it printed is what to look at (the lines above that were left alone or are by hand, first).");
      } else
        say(" It typechecks.");
    }

    for(const option of adding)
      for(const note of kitManifests.get(option)?.notes ?? [])
        say(`\n ${dim("•")} ${note}`);

    if(added.some(path => path.startsWith("database/migrations/")))
      say(`\n ${dim("•")} It has tables of its own: run ${bold("node coven migrate")}.`);

    say(`\n ${failed ? "Not finished: see above." : "Done."} The project's package.json records ${after.length ? after.join(", ") : "no options"}.\n`);

    return failed ? 1 : 0;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
