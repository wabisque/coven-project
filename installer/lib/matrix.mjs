// Every combination of starter kit and options, each composed, installed, typechecked, migrated and tested by verify.mjs — what has to be green before a release. `node installer/lib/matrix.mjs
// --tarballs <folder> [--jobs 3]`. Options that need a kit that isn't chosen (Realtime needs Auth) are left out of those combinations. Needs MySQL (root, no password).
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { KITS, OPTIONS } from "./compose.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const args = process.argv.slice(2);
const jobs = Number(args.includes("--jobs") ? args[args.indexOf("--jobs") + 1] : 3);
const passed = args.includes("--tarballs") ? ["--tarballs", args[args.indexOf("--tarballs") + 1]] : [];
const needs = Object.fromEntries(OPTIONS.map(option => [option, JSON.parse(readFileSync(join(root, "kits", option, "kit.json"), "utf8")).requires ?? []]));
const combos = [];

for(const kit of KITS)
  for(let mask = 0; mask < 1 << OPTIONS.length; mask++) {
    const options = OPTIONS.filter((_, index) => mask & (1 << index));
    const have = new Set(kit == "none" ? [] : kit == "auth" ? ["auth"] : ["auth", "organisations"]);

    if(options.every(option => needs[option].every(need => have.has(need))))
      combos.push([kit, ...options]);
  }

console.log(`${combos.length} combinations, ${jobs} at a time\n`);

const results = [];
let next = 0;

async function worker() {
  while(next < combos.length) {
    const combo = combos[next++];
    const started = Date.now();
    const output = await new Promise(resolveRun => {
      let text = "";
      const child = spawn(process.execPath, [join(root, "installer/lib/verify.mjs"), ...combo, ...passed], { cwd: root });

      child.stdout.on("data", chunk => text += chunk);
      child.stderr.on("data", chunk => text += chunk);
      child.on("close", code => resolveRun({ code, text }));
    });
    const tests = /(\d+) tests passed/.exec(output.text)?.[1];
    const ok = output.code === 0 && !/^FAIL/m.test(output.text);

    results.push({ combo, ok, tests, seconds: Math.round((Date.now() - started) / 1000), text: output.text });
    console.log(`${ok ? "ok  " : "FAIL"} ${combo.join(" + ").padEnd(52)} ${ok ? `${tests} tests` : ""} (${Math.round((Date.now() - started) / 1000)} s)`);

    if(!ok)
      console.log(output.text.split("\n").filter(line => !line.startsWith("npm notice")).slice(-18).join("\n"));
  }
}

await Promise.all(Array.from({ length: jobs }, worker));

const failed = results.filter(result => !result.ok);

console.log(`\n${results.length - failed.length} of ${results.length} combinations pass${failed.length ? `; failing: ${failed.map(each => each.combo.join("+")).join(", ")}` : ""}`);
process.exit(failed.length ? 1 : 0);
