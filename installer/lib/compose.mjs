// Composes a project: a copy of the starter skeleton, with the chosen starter kit and options laid over it. Used by `coven new`, and by the tests that make every combination.
//
// A kit (or an option) is a folder in kits/: `kit.json` and `files/`. Its `files/` are copied over the project as they are (a file the skeleton or an earlier kit has is replaced), and its
// `patches` (each with an optional `if`: the id of another kit or option it needs) add lines to what's already there at a marker — a comment `@coven:<name>` in the file, which the lines go in front of, so the marker is there for the next to use. Its `env`
// entries are added to `.env.example`. A text file's `{{#if x}}…{{/if}}` and `{{#unless x}}…{{/unless}}` lines (x: a kit's or an option's id) keep or drop what's between them; `Coven Starter`,
// `coven_starter` and `COVEN_STARTER` in any text file (and any file's name) become the app's name and its slug, as it is and in capitals (what its database, its cookie and its units are named after).
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

// What the skeleton has that a new project doesn't: the installer and the kits themselves, the repository's own, and what's made as it runs.
export const LEFT_OUT = new Set(["installer", "kits", ".git", ".github", "node_modules", "graphify-out", "dist-release", "package-lock.json", ".env", ".DS_Store"]);

// The order they're laid over the project in: the starter kit first, then the options. There is one kit, Auth, the basic one every project has; another would be added here when it's needed.
export const KITS = ["auth"];
// What were kits once, and aren't now: said so, rather than "must be one of auth".
export const RETIRED = { none: "Auth is the basic kit now, which every project has", organisations: "it was removed; a kit comes back when it's needed" };
export const OPTIONS = ["realtime", "backups", "files", "deployment"];

const TEXT = /\.(ts|mjs|js|json|md|sh|service|target|conf|sql|example|d\.ts|txt|yml|yaml)$|(^|\/)(\.gitignore|\.nvmrc|\.env\.[a-z]+)$/;
const isText = path => TEXT.test(path) || /(^|\/)\.env/.test(path);

export function walk(folder) {
  return readdirSync(folder).flatMap(name => statSync(join(folder, name)).isDirectory() ? walk(join(folder, name)) : [join(folder, name)]);
}

// The kits and options a choice means, in the order they're applied: the kit, then the options.
export function chosen({ kit = KITS[0], options = [] }) {
  if(!KITS.includes(kit))
    throw new Error(kit in RETIRED ? `The ${kit} kit is gone: ${RETIRED[kit]}.` : `The starter kit must be one of ${KITS.join(", ")}; "${kit}" isn't.`);

  const unknown = options.filter(option => !OPTIONS.includes(option));

  if(unknown.length)
    throw new Error(`Unknown option${unknown.length == 1 ? "" : "s"}: ${unknown.join(", ")}. The options are ${OPTIONS.join(", ")}.`);

  return [kit, ...OPTIONS.filter(option => options.includes(option))];
}

// Whether a choice can be made, before anything is: the kit and options exist, and each option has the kits it needs. Throws what to say.
export function check(answers, kits) {
  const applied = chosen(answers);
  const on = new Set(applied);

  for(const id of applied) {
    const manifest = JSON.parse(readFileSync(join(kits, id, "kit.json"), "utf8"));

    for(const needed of manifest.requires ?? [])
      if(!on.has(needed))
        throw new Error(`${manifest.title ?? id} needs ${needed}, which isn't chosen.`);
  }
}

// Keeps or drops the lines between `{{#if x}}` and `{{/if}}` (or `{{#unless x}}` … `{{/unless}}`), nested or not; the tag lines go either way, whether bare or after `//`, `#` or `<!--`. Both
// tags on one line keep or drop the words between them.
export function conditionals(text, on) {
  // Within one line first: `three{{#if realtime}} and /ws{{/if}}`.
  text = text.replace(/\{\{#(if|unless) ([\w-]+)\}\}(.*?)\{\{\/\1\}\}/g, (_, kind, name, inner) => (kind == "if") == on.has(name) ? inner : "");

  const tag = /^\s*(?:\/\/|#|<!--)?\s*\{\{(#if|#unless|\/if|\/unless)(?: ([\w-]+))?\}\}\s*(?:-->)?\s*$/;
  const stack = [];
  const out = [];

  for(const line of text.split("\n")) {
    const found = tag.exec(line);

    if(found) {
      const [, kind, name] = found;

      if(kind == "#if" || kind == "#unless")
        stack.push(kind == "#if" ? on.has(name) : !on.has(name));
      else if(stack.pop() === undefined)
        throw new Error(`A {{${kind}}} has nothing to close.`);

      continue;
    }

    if(stack.every(Boolean))
      out.push(line);
  }

  if(stack.length)
    throw new Error("A {{#if}} or {{#unless}} was never closed.");

  return out.join("\n");
}

// Adds lines in front of the marker `@coven:<marker>` in a file's text; the marker must be there once.
export function patched(text, file, marker, lines) {
  const rows = text.split("\n");
  const found = new RegExp(`@coven:${marker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`);
  const at = rows.flatMap((row, index) => found.test(row) ? [index] : []);

  if(at.length != 1)
    throw new Error(`${file}: expected the marker @coven:${marker} once, found it ${at.length} times.`);

  rows.splice(at[0], 0, ...lines);

  return rows.join("\n");
}

// Writes a project to `target`. `answers`: { name, slug, kit, options }; `skeleton` and `kits` are the folders to read; `frameworkRange` is how package.json asks for Coven (`^0.1.0`).
export function compose({ skeleton, kits, target, answers, frameworkRange, onFile = () => {} }) {
  const { name, slug } = answers;
  const applied = chosen(answers);
  const on = new Set(applied);
  const names = text => text.replaceAll("Coven Starter", name).replaceAll("coven_starter", slug).replaceAll("COVEN_STARTER", slug.toUpperCase());
  const written = new Map();
  const modes = new Map();
  const notes = [];

  const put = (source, from) => {
    // A file's name may carry the slug too (`coven_starter-api.service`), and `_gitignore` is `.gitignore`: npm leaves a `.gitignore` out of what it packs.
    const path = names(source).replace(/(^|\/)_gitignore$/, "$1.gitignore");
    const to = join(target, path);

    mkdirSync(dirname(to), { recursive: true });

    // A script stays executable.
    modes.set(path, statSync(from).mode & 0o777);

    if(isText(path))
      written.set(path, names(readFileSync(from, "utf8")));
    else {
      copyFileSync(from, to);
      written.delete(path);
    }

    onFile(path);
  };
  const read = path => written.get(path) ?? (existsSync(join(target, path)) ? readFileSync(join(target, path), "utf8") : null);

  // The skeleton.
  for(const file of walk(skeleton)) {
    const path = relative(skeleton, file);

    // Not the logs a developer's own machine has written into storage/logs, nor the files it has uploaded into storage/app (each folder itself stays, by its .gitkeep).
    if(!LEFT_OUT.has(path.split("/")[0]) && !path.endsWith(".DS_Store") && !(/^storage\/(logs|app|framework)\//.test(path) && !path.endsWith(".gitkeep")))
      put(path, file);
  }

  // What every project has (its README, which says what was chosen), then the kits and options, in order.
  for(const id of [...(existsSync(join(kits, "base")) ? ["base"] : []), ...applied]) {
    const folder = join(kits, id);
    const manifest = JSON.parse(readFileSync(join(folder, "kit.json"), "utf8"));

    for(const needed of manifest.requires ?? [])
      if(!on.has(needed))
        throw new Error(`${manifest.title ?? id} needs ${needed}, which isn't chosen.`);

    if(existsSync(join(folder, "files")))
      for(const file of walk(join(folder, "files")))
        put(relative(join(folder, "files"), file), file);

    // `files-if/<id>/…` are copied only when the kit or option <id> is chosen too (a test that needs two options).
    for(const other of on)
      if(existsSync(join(folder, "files-if", other)))
        for(const file of walk(join(folder, "files-if", other)))
          put(relative(join(folder, "files-if", other), file), file);

    for(const patch of (manifest.patches ?? []).filter(each => !each.if || on.has(each.if))) {
      const text = read(patch.file);

      if(text === null)
        throw new Error(`${id}: ${patch.file} isn't there to patch.`);

      written.set(patch.file, patched(text, patch.file, patch.marker, patch.insert.map(names)));
    }

    for(const entry of (manifest.env ?? []).filter(each => !each.if || on.has(each.if))) {
      const text = read(".env.example") ?? "";
      const line = `${entry.key}=${entry.value}`;
      const own = new RegExp(`^${entry.key}=.*$`, "m");

      written.set(".env.example", own.test(text) ? text.replace(own, line) : `${text.replace(/\n*$/, "\n")}${entry.comment ? `\n${entry.comment.split("\n").map(row => `# ${row}`).join("\n")}\n` : "\n"}${line}\n`);
    }

    // What the tests' own environment (`.env.testing`) needs too.
    for(const entry of manifest.envTesting ?? []) {
      const text = read(".env.testing") ?? "";
      const own = new RegExp(`^${entry.key}=.*$`, "m");

      written.set(".env.testing", own.test(text) ? text.replace(own, `${entry.key}=${entry.value}`) : `${text.replace(/\n*$/, "\n")}${entry.key}=${entry.value}\n`);
    }

    notes.push(...(manifest.notes ?? []));
  }

  // package.json asks for Coven by version, not by the path it's developed beside.
  const manifest = JSON.parse(read("package.json"));

  manifest.name = slug;
  manifest.description = `${name}, on Coven`;

  // The starter's own scripts for making and testing every combination (`installer/` isn't in a project) aren't a project's.
  for(const script of ["verify", "matrix"])
    delete manifest.scripts?.[script];

  for(const section of ["dependencies", "devDependencies"])
    for(const [dependency, range] of Object.entries(manifest[section] ?? {}))
      if(dependency.startsWith("@coven-js/") && String(range).startsWith("file:"))
        manifest[section][dependency] = frameworkRange;

  written.set("package.json", `${JSON.stringify(manifest, null, 2)}\n`);

  // Conditionals, then to disk.
  for(const [path, text] of written) {
    writeFileSync(join(target, path), text.includes("{{#") ? conditionals(text, on) : text);

    if(modes.has(path))
      chmodSync(join(target, path), modes.get(path));
  }

  return { applied, notes, files: [...new Set([...written.keys()])] };
}
