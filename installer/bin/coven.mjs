#!/usr/bin/env node
// The Coven installer: `coven new school` starts a new Coven application, and `coven upgrade` moves an existing one to a newer Coven. (`npx @coven-js/installer new school` does the same with nothing installed first.)
import { readFileSync } from "node:fs";
import { run, USAGE } from "../lib/new.mjs";
import { run as add } from "../lib/add.mjs";
import { run as upgrade, USAGE as UPGRADE } from "../lib/upgrade.mjs";

const [command, ...rest] = process.argv.slice(2);

if(command == "new") {
  process.exitCode = await run(rest);
} else if(command == "add") {
  process.exitCode = await add(rest);
} else if(command == "upgrade") {
  process.exitCode = await upgrade(rest);
} else if(command == "--version" || command == "-v") {
  console.log(JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version);
} else {
  console.log(`Coven — the installer\n\n  coven new <folder>   start a new application\n  coven add <option>   add realtime, backups, files or deployment to this application\n  coven upgrade        move this application to a newer Coven\n  coven --version\n\n${command && command != "help" && command != "--help" ? `"${command}" isn't a command.\n\n` : ""}${USAGE}\n\n${UPGRADE}`);
  process.exitCode = command && command != "help" && command != "--help" ? 1 : 0;
}
