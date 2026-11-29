import { ConsoleKernel, Log } from "@hex-js/hex";
import { createApp } from "#bootstrap/app";

// Hex's command line for Ledger's API, as Laravel's artisan (`npm run hex migrate`, or `node hex.ts list`):
// the app made as server.ts makes it, and the console kernel running the command it's given.
const app = createApp();

// What nothing caught — in a worker, say, which runs for days — is logged as critical, and the process ends with 1 (H29).
Log.handleUncaught();

process.exitCode = await new ConsoleKernel(app, { name: "npm run hex" }).handle(process.argv.slice(2));
