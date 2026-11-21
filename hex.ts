import { ConsoleKernel } from "@hex-js/hex";
import { createApp } from "#bootstrap/app";

// Hex's command line for Ledger's API, as Laravel's artisan (`npm run hex migrate`, or `node hex.ts list`):
// the app made as server.ts makes it, and the console kernel running the command it's given.
process.exitCode = await new ConsoleKernel(createApp(), { name: "npm run hex" }).handle(process.argv.slice(2));
