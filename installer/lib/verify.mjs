// Composes a combination into a scratch folder and proves it: installs from the tarballs of the Coven packages given (`--tarballs <folder>`), or from the registry, typechecks, migrates a
// fresh database and runs the tests. `node installer/lib/verify.mjs auth realtime` — the kit (none, auth, organisations) first, then options. Needs MySQL (root, no password, or DB_* in the
// environment) to make `<slug>` and `<slug>_testing`.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { compose, KITS } from "./compose.mjs";

const root = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const args = process.argv.slice(2);
const tarballs = args.includes("--tarballs") ? resolve(args[args.indexOf("--tarballs") + 1]) : null;
const keep = args.includes("--keep");
// The Coven the project asks for: the framework's own version (the folder beside this repository), or COVEN_VERSION, as `coven new` does.
const covenVersion = process.env.COVEN_VERSION ?? JSON.parse(readFileSync(join(root, "..", "coven-framework", "packages", "coven", "package.json"), "utf8")).version;
// `--write-tables`: the kit's own tables.d.ts is written from what migrating makes, instead of checked against it (for a kit alone, with no options).
const writeTables = args.includes("--write-tables");
const words = args.filter((arg, index) => !arg.startsWith("--") && args[index - 1] != "--tarballs");
const kit = KITS.includes(words[0]) ? words[0] : "none";
const options = words.filter(word => !KITS.includes(word));
const slug = `verify_${[kit, ...options].join("_")}`.replace(/[^a-z0-9_]/g, "_").slice(0, 40);
const target = mkdtempSync(join(tmpdir(), `coven-${slug}-`));
const run = (command, commandArgs, options = {}) => spawnSync(command, commandArgs, { cwd: target, encoding: "utf8", ...options });
const mysql = sql => spawnSync("mysql", ["-uroot", "-h127.0.0.1", "-e", sql], { encoding: "utf8" });
const step = (label, result) => {
  const ok = result.status === 0;

  console.log(`${ok ? "ok  " : "FAIL"} ${label}`);

  if(!ok) {
    console.log((result.stdout + result.stderr).split("\n").slice(-25).join("\n"));
    process.exitCode = 1;
  }

  return ok;
};

console.log(`\n== ${kit}${options.length ? ` + ${options.join(", ")}` : ""}  (${target})`);

const { applied } = compose({ skeleton: root, kits: join(root, "kits"), target, answers: { name: "Verify App", slug, kit, options }, frameworkRange: `^${covenVersion}` });

console.log(`   applied: ${applied.join(", ") || "nothing"}`);

if(tarballs) {
  const manifest = JSON.parse(readFileSync(join(target, "package.json"), "utf8"));
  // `coven-js-coven-0.2.0.tgz` is `@coven-js/coven`, `mana-js-mana-0.2.0.tgz` is `@mana-js/mana` (views use Mana, so its packages are in the folder too).
  const files = Object.fromEntries(readdirSync(tarballs).flatMap(file => {
    const found = /^(coven|mana)-js-(.+)-\d+\.\d+\.\d+\.tgz$/.exec(file);

    return found ? [[`@${found[1]}-js/${found[2]}`, join(tarballs, file)]] : [];
  }));

  for(const section of ["dependencies", "devDependencies"])
    for(const name of Object.keys(manifest[section] ?? {}))
      if(files[name])
        manifest[section][name] = `file:${files[name]}`;

  manifest.overrides = Object.fromEntries(Object.entries(files).map(([name, file]) => [name, `file:${file}`]));
  writeFileSync(join(target, "package.json"), JSON.stringify(manifest, null, 2));
}

mysql(`drop database if exists ${slug}; drop database if exists ${slug}_testing; create database ${slug}; create database ${slug}_testing`);

writeFileSync(join(target, ".env"), readFileSync(join(target, ".env.example"), "utf8").replace(/^APP_KEY=.*$/m, "APP_KEY=base64:dmVyaWZ5IHJ1bnMgb25seSwgbmV2ZXIgYSBzZXJ2ZXIncyBrZXk="));

const tablesFile = join(target, "database", "tables.d.ts");
const shipped = existsSync(tablesFile) ? readFileSync(tablesFile, "utf8") : "";
const installed = step("npm install", run("npm", ["install", "--no-audit", "--no-fund"]));
// A new project must typecheck before it has migrated: the kit ships the tables' types it would make.
const typed = installed && (writeTables || step("typecheck, before migrating", run("npx", ["tsc"])));
const migrated = typed && step("migrate", run("node", ["coven.ts", "migrate"]));
const made = migrated ? readFileSync(tablesFile, "utf8") : "";

if(migrated && writeTables) {
  const destination = join(root, "kits", kit, "files", "database", "tables.d.ts");

  mkdirSync(dirname(destination), { recursive: true });
  writeFileSync(destination, made);
  console.log(`   wrote ${destination.replace(root + "/", "")}`);
} else if(migrated && made != shipped) {
  console.log("FAIL the kit's database/tables.d.ts is stale: migrating makes a different one (run this with --write-tables for the kit alone)");
  process.exitCode = 1;
}

const typedAfter = migrated && step("typecheck, after migrating", run("npx", ["tsc"]));
const tested = typedAfter && step("tests", run("npm", ["test"], { env: { ...process.env, CI: "1" }, timeout: 240000, killSignal: "SIGKILL" }));

if(tested) {
  const summary = /ℹ pass (\d+)/.exec(run("npm", ["test"]).stdout)?.[1];

  console.log(`   ${summary ?? "?"} tests passed`);
}

mysql(`drop database if exists ${slug}; drop database if exists ${slug}_testing`);

if(!keep && process.exitCode !== 1)
  rmSync(target, { recursive: true, force: true });
