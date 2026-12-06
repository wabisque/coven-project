// `coven new <folder>`: asks what the application is to have, makes the folder from the starter and the kit and options chosen, writes its `.env` with a key of its own, and — if asked — installs what
// it needs and makes its tables. Everything it asks can be said on the command line (`--kit`, `--with`, `--db`, `--no-install`, `--migrate`, `--yes`), so it runs with no one there.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { check, compose, KITS, OPTIONS } from "./compose.mjs";
import { confirm, multiselect, select, text } from "./prompts.mjs";

export const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// Published, the starter and the kits are beside this file's folder (`template/`, `kits/`, made by `npm pack`); in the repository they're the repository itself.
export const packed = existsSync(join(here, "template"));
export const skeleton = packed ? join(here, "template") : resolve(here, "..");
export const kitsFolder = packed ? join(here, "kits") : resolve(here, "..", "kits");

const TITLES = { none: "None", auth: "Auth", organisations: "Organisations" };
const dim = text => `\x1b[2m${text}\x1b[22m`;
const bold = text => `\x1b[1m${text}\x1b[22m`;

// The kits' and options' own words, from their kit.json.
const about = id => JSON.parse(readFileSync(join(kitsFolder, id, "kit.json"), "utf8"));

// "my-school" is "my_school" to a database and a cookie: lower case, letters and digits, and not starting with a digit.
export function slugOf(text) {
  const slug = text.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "app";

  return /^[0-9]/.test(slug) ? `app_${slug}` : slug;
}

// "my-school" as people read it: "My School".
export function titleOf(text) {
  return slugOf(text).split("_").map(word => word[0].toUpperCase() + word.slice(1)).join(" ");
}

function parse(argv) {
  const flags = {};
  const words = [];

  for(const arg of argv) {
    if(arg.startsWith("--")) {
      const [key, ...rest] = arg.slice(2).split("=");

      flags[key] = rest.length ? rest.join("=") : true;
    } else if(arg == "-y")
      flags.yes = true;
    else
      words.push(arg);
  }

  return { flags, words };
}

export const USAGE = `Usage: coven new <folder> [options]

  <folder>            where to make the application; its name makes the app's and its database's
  --name="My School"  the app's name as people see it, if the folder's isn't it
  --kit=<kit>         none, auth or organisations (what the first page of questions asks)
  --with=<options>    realtime, backups, files, deployment — a comma-separated list
  --db=<name>         the database's name (the folder's, unless said)
  --no-install        don't run npm install
  --migrate           make the database and its tables when installed
  --yes, -y           ask nothing: take what's said, and the defaults for the rest (the Auth kit, no options)
  --force             make it in a folder that has things in it, writing over files of the same name

The kits: none (the server, health checks, sessions, queue, mail), auth (+ registering, signing in, password reset, email confirmation, a profile), organisations (+ workspaces with members, roles and
invitations). The options: realtime (a WebSocket server; needs auth), backups, files (PDF, Excel and CSV), deployment (systemd, nginx and deploy scripts).`;

// A new key for the app: 32 random bytes, as `coven key:generate` makes one.
const newKey = () => `base64:${randomBytes(32).toString("base64")}`;

// `.env` from `.env.example`, with the key and the database: what `coven new` writes, and `.env` is never overwritten after.
export function environment(example, { key, database }) {
  return example.replace(/^APP_KEY=.*$/m, `APP_KEY=${key}`).replace(/^DB_DATABASE=.*$/m, `DB_DATABASE=${database}`);
}

// Makes the database the app names, if it isn't there, with the connection `.env` gives it — through the app's own mysql2, so nothing but Node is needed, and the password never goes on a command line.
function createDatabase(folder) {
  const script = `
    import { readFileSync } from "node:fs";
    import { createRequire } from "node:module";
    const env = Object.fromEntries(readFileSync(".env", "utf8").split("\\n").filter(line => /^[A-Z_]+=/.test(line)).map(line => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1).replace(/^"(.*)"$/, "$1")]));
    const mysql = createRequire(import.meta.url)("mysql2/promise");
    const connection = await mysql.createConnection({ host: env.DB_HOST, port: Number(env.DB_PORT), user: env.DB_USERNAME, password: env.DB_PASSWORD });
    await connection.query("CREATE DATABASE IF NOT EXISTS \`" + env.DB_DATABASE.replace(/\`/g, "") + "\` CHARACTER SET utf8mb4");
    await connection.query("CREATE DATABASE IF NOT EXISTS \`" + env.DB_DATABASE.replace(/\`/g, "") + "_testing\` CHARACTER SET utf8mb4");
    await connection.end();
  `;

  return spawnSync(process.execPath, ["--input-type=module", "-e", script], { cwd: folder, encoding: "utf8" });
}

// Runs `coven new`. `io` is { input, output } for the prompts (a test types into them); the answer is the exit code.
export async function run(argv, io = {}) {
  const input = io.input ?? process.stdin;
  const output = io.output ?? process.stdout;
  const say = line => output.write(`${line}\n`);
  const { flags, words } = parse(argv);

  if(flags.help || flags.h) {
    say(USAGE);

    return 0;
  }

  const [major = 0, minor = 0] = process.versions.node.split(".").map(Number);

  if(major < 22 || (major == 22 && minor < 18)) {
    say(`Coven runs TypeScript with Node itself, which needs Node 22.18 or later (24 is current); this is ${process.versions.node}.`);

    return 1;
  }

  const interactive = Boolean(input.isTTY && output.isTTY) && !flags.yes;
  const options = { input, output };
  let target = words[0];

  if(!target) {
    if(!interactive) {
      say(USAGE);

      return 1;
    }

    say(`\n ${bold("Coven")} ${dim("— a new application")}\n`);
    target = await text("What is the application's folder called?", { ...options, initial: "my-app", check: answer => /^[\w.-]+$/.test(answer) ? null : "Letters, digits, dots, dashes and underscores." });
  } else if(interactive)
    say(`\n ${bold("Coven")} ${dim("— a new application")}\n`);

  const folder = resolve(target);

  if(!flags.force && existsSync(folder) && readdirSync(folder).length) {
    say(`${folder} isn't empty: choose a folder that doesn't exist, an empty one, or say --force.`);

    return 1;
  }

  const slug = slugOf(basename(folder));
  const name = typeof flags.name == "string" ? flags.name : titleOf(basename(folder));

  // The starter kit.
  let kit = typeof flags.kit == "string" ? flags.kit : null;

  if(kit !== null && !KITS.includes(kit)) {
    say(`The starter kit must be one of ${KITS.join(", ")}; "${kit}" isn't.`);

    return 1;
  }

  if(kit === null)
    kit = interactive ? await select("Which starter kit would you like?", KITS.map(id => ({ value: id, label: TITLES[id], hint: id == "none" ? "The server, health checks, sessions, queue and mail: nothing about users." : about(id).description })), { ...options, initial: 1 }) : "auth";

  // The options.
  let withs = typeof flags.with == "string" ? flags.with.split(",").map(word => word.trim()).filter(Boolean) : null;

  if(withs === null && interactive) {
    const have = new Set(kit == "none" ? [] : kit == "auth" ? ["auth"] : ["auth", "organisations"]);

    withs = await multiselect("Which optional features?", OPTIONS.map(id => {
      const needs = (about(id).requires ?? []).filter(need => !have.has(need));

      return { value: id, label: about(id).title, hint: about(id).description, disabled: needs.length ? `needs ${needs.join(" and ")}` : undefined };
    }), options);
  }

  withs ??= [];

  try {
    check({ kit, options: withs }, kitsFolder);
  } catch(error) {
    say(error.message);

    return 1;
  }

  // The database, installing, migrating.
  const database = typeof flags.db == "string" ? flags.db : interactive ? await text("What is the database called?", { ...options, initial: slug, check: answer => /^\w+$/.test(answer) ? null : "Letters, digits and underscores." }) : slug;
  const install = flags["no-install"] ? false : interactive ? await confirm("Install the dependencies now (npm install)?", options) : !flags["no-install"] && Boolean(flags.install ?? flags.yes ?? false);
  const migrate = !install ? false : flags.migrate ? true : interactive ? await confirm("Make the database and its tables now? (needs MySQL; uses the connection in .env)", { ...options, initial: false }) : false;

  // Making it.
  mkdirSync(folder, { recursive: true });

  const versions = packed ? JSON.parse(readFileSync(join(here, "versions.json"), "utf8")) : { coven: JSON.parse(readFileSync(resolve(here, "..", "..", "coven-framework", "packages", "coven", "package.json"), "utf8")).version };
  const { applied, notes } = compose({ skeleton, kits: kitsFolder, target: folder, answers: { name, slug, kit, options: withs }, frameworkRange: `^${versions.coven}` });
  const key = newKey();

  // What it was made of, kept in package.json: `coven upgrade` compares the project with the starter these choices make.
  const made = JSON.parse(readFileSync(join(folder, "package.json"), "utf8"));

  made.coven = { starter: versions.coven, kit, with: withs, name };
  writeFileSync(join(folder, "package.json"), `${JSON.stringify(made, null, 2)}\n`);

  writeFileSync(join(folder, ".env"), environment(readFileSync(join(folder, ".env.example"), "utf8"), { key, database }));

  if(database != slug) {
    const testing = join(folder, ".env.testing");

    writeFileSync(testing, readFileSync(testing, "utf8").replace(/^DB_DATABASE=.*$/m, `DB_DATABASE=${database}_testing`));
  }

  say(`\n ${bold(name)} is in ${folder}${applied.length ? ` ${dim(`(${applied.map(id => about(id).title).join(", ")})`)}` : ""}\n`);

  let installed = false;

  if(install) {
    say(dim(" Installing what it needs (npm install)…\n"));

    const done = spawnSync("npm", ["install", "--no-audit", "--no-fund"], { cwd: folder, stdio: ["ignore", "inherit", "inherit"], shell: process.platform == "win32" });

    installed = done.status === 0;

    if(!installed)
      say("\n npm install failed; fix what it said, then run it again in the folder.");
  }

  let migrated = false;

  if(migrate && installed) {
    const created = createDatabase(folder);

    if(created.status !== 0)
      say(`\n Couldn't make the database ${database}: ${(created.stderr.trim().split("\n").at(-1) ?? "").slice(0, 200)}\n Make it (and ${database}_testing) in MySQL, and set DB_USERNAME and DB_PASSWORD in .env if it isn't root with no password.`);
    else {
      const ran = spawnSync(process.execPath, ["coven.ts", "migrate"], { cwd: folder, encoding: "utf8" });

      migrated = ran.status === 0;
      say(migrated ? " The database is made, and its tables." : `\n The tables weren't made: ${(ran.stderr.trim().split("\n").at(-1) ?? "").slice(0, 200)}`);
    }
  }

  const relative = target.startsWith("/") ? folder : target;

  say(`\n Next:\n\n   cd ${relative}${installed ? "" : "\n   npm install"}${migrated ? "" : `\n   # make the database ${database} (and ${database}_testing, for the tests) in MySQL — set DB_USERNAME and DB_PASSWORD in .env if it isn't root with no password\n   node coven migrate`}\n   npm run dev          ${dim("# http://localhost:3000 — GET /up")}\n   npm test\n`);

  for(const note of notes)
    say(` ${dim("•")} ${note}`);

  say(`\n The README says what's where.\n`);

  return 0;
}
