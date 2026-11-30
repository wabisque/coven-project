import { ConsoleKernel, Log } from "@coven-js/coven";
import { createApp } from "#bootstrap/app";

// Coven's command line for the app, as Laravel's artisan (`npm run coven migrate`, or `node coven.ts list`):
// the app made as server.ts makes it, and the console kernel running the command it's given.
const app = createApp();

// What nothing caught — in a worker, say, which runs for days — is logged as critical, and the process ends with 1.
Log.handleUncaught();

process.exitCode = await new ConsoleKernel(app, { name: "npm run coven" }).handle(process.argv.slice(2));
