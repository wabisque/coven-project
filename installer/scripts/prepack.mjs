// What `npm pack` and `npm publish` do first: the starter and the kits are copied beside the installer, so what's published is complete, and the version of Coven the starter asks for is written down.
// `--clean` (after packing) takes them away again, so the repository holds one copy. Run by hand to see what would be packed: `node scripts/prepack.mjs`, then `--clean`.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const root = resolve(here, "..");
// What the starter has that a new project doesn't (compose.mjs's own list, which it applies again).
const LEFT_OUT = new Set(["installer", "kits", ".git", ".github", "node_modules", "graphify-out", "dist-release", "package-lock.json", ".env", ".DS_Store"]);

if(process.argv.includes("--clean")) {
  for(const path of ["template", "kits", "versions.json", "CHANGELOG.md"])
    rmSync(join(here, path), { recursive: true, force: true });

  process.exit(0);
}

for(const path of ["template", "kits"])
  rmSync(join(here, path), { recursive: true, force: true });

mkdirSync(join(here, "template"), { recursive: true });

for(const name of readdirSync(root))
  if(!LEFT_OUT.has(name) && !name.endsWith(".DS_Store"))
    cpSync(join(root, name), join(here, "template", name), { recursive: true, filter: source => !source.endsWith(".DS_Store") && !/storage\/logs\/.+/.test(source) });

// npm leaves a `.gitignore` out of a package, so the starter's goes as `_gitignore`, which compose.mjs names again.
for(const [folder] of [[join(here, "template")]])
  if(existsSync(join(folder, ".gitignore")))
    renameSync(join(folder, ".gitignore"), join(folder, "_gitignore"));

cpSync(join(root, "kits"), join(here, "kits"), { recursive: true, filter: source => !source.endsWith(".DS_Store") });

// The version of Coven the starter asks for: the framework's, from the folder beside this repository, or COVEN_VERSION.
const framework = join(root, "..", "coven-framework", "packages", "coven", "package.json");
const version = process.env.COVEN_VERSION ?? (existsSync(framework) ? JSON.parse(readFileSync(framework, "utf8")).version : null);

if(!version)
  throw new Error("The version of Coven the starter asks for isn't known: put coven-framework beside this repository, or set COVEN_VERSION.");

// What changed between the versions: the framework's changelog, which `coven upgrade` reads.
const changelog = join(root, "..", "coven-framework", "CHANGELOG.md");

if(existsSync(changelog))
  cpSync(changelog, join(here, "CHANGELOG.md"));

writeFileSync(join(here, "versions.json"), `${JSON.stringify({ coven: version }, null, 2)}\n`);
console.log(`Packed the starter (${readdirSync(join(here, "template")).length} entries), ${readdirSync(join(here, "kits")).length} kits and options, for Coven ${version}.`);
