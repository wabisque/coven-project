import { config, serve } from "@hex-js/hex";
import { createApp } from "#bootstrap/app";

// Serves Ledger's API (`npm start`, or `npm run dev` to restart on changes): boots the app, which loads
// `.env` and config/, then listens on `app.port`, and stops cleanly on Ctrl+C or a termination signal.
const app = createApp();

await app.boot();

const server = await serve(app, { port: config("app.port") });

console.log(`${config("app.name")} is listening on http://localhost:${server.port}`);

const stop = () => void app.terminate();

process.once("SIGINT", stop);
process.once("SIGTERM", stop);
