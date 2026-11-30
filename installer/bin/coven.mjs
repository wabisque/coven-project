#!/usr/bin/env node
// The Coven installer: `coven new school` starts a new Coven application. (`npx @coven-js/installer new school` does the same with nothing installed first.)
import { readFileSync } from "node:fs";
import { run, USAGE } from "../lib/new.mjs";

const [command, ...rest] = process.argv.slice(2);

if(command == "new") {
  process.exitCode = await run(rest);
} else if(command == "--version" || command == "-v") {
  console.log(JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version);
} else {
  console.log(`Coven — the installer\n\n  coven new <folder>   start a new application\n  coven --version\n\n${command && command != "help" && command != "--help" ? `"${command}" isn't a command.\n\n` : ""}${USAGE}`);
  process.exitCode = command && command != "help" && command != "--help" ? 1 : 0;
}
