import { env } from "@coven-js/coven";

// Health: `GET /up` says the process answers; `GET /health` runs the checks — the database, the cache, the storage folder, the queue's backlog and failed jobs, a worker and the
// scheduler that have reported lately, the WebSocket server, the last backup — and answers 503 if one the app can't serve without fails. Anyone sees each check's status; the words
// (what's wrong, where) only a caller with HEALTH_TOKEN (16 characters or more: `Authorization: Bearer …`) does. `npm run coven health:check` and `npm run coven doctor` say the same at a prompt.
export default {
  token: env("HEALTH_TOKEN", null),
};
