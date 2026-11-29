# hex-project

Ledger's API, on [Hex](../hex-framework): sessions and sign-in, organisations and their members, and the books — the
chart, the journal, contacts, invoices, bills, payments, credit notes, the reports and the dashboard. Ledger's front end
(`mana-project`) runs on it end to end; its tests use a fake of this API (`tests/support/stub.ts`).

```sh
npm install
cp .env.example .env    # then set DB_USERNAME and DB_PASSWORD for your MySQL
npm run hex key:generate  # the app's key, in .env's APP_KEY, which signs its links
npm run hex migrate     # makes the tables in DB_DATABASE (hex_ledger), and writes database/tables.d.ts
npm run hex db:seed     # the stub's world: ama@mensah.test and the rest, each with "password"
npm run dev        # serves it on APP_PORT, restarting on changes
npm run dev:all    # the server, the queue worker, the scheduler and the WebSocket server together, each restarted on changes
npm test           # its tests, on the test database (hex_ledger_testing), each rolled back
npm run typecheck  # TypeScript's check; Node runs the code without building it
npm run hex        # Hex's commands, as Laravel's artisan: `npm run hex migrate`
```

It needs Node 22.18 or later, which runs TypeScript by stripping its types, Hex beside it, in
`../hex-framework`, and MySQL 8, with two databases: `hex_ledger`, and `hex_ledger_testing` for the tests
(`.env.testing` names it, over `.env`'s other settings; `npm test` migrates it afresh, then runs the test files
one at a time, each test in a transaction rolled back after it). It's laid out as a Laravel app is:

- `bootstrap/app.ts` makes the app; `server.ts` serves it; `hex.ts` runs its commands (`npm run hex list`).
- `config/` holds its configuration, read from `.env` with `env()`; `config/config.d.ts` types it.
- `routes/api.ts` declares its routes, under `/api`; `app/Http/Controllers/` answers them.
- `app/Models/` holds its models — `User` and `Organisation`, typed by `database/tables.d.ts` — and
  `database/factories/` their factories, for tests and seeders.
- `database/migrations/` holds its migrations, which `npm run hex migrate` runs against the database `.env`
  names (MySQL 8), writing the tables' types to `database/tables.d.ts` for the query builder;
  `database/seeders/` its seeders (`npm run hex db:seed`). `npm run hex make:migration create_x_table` makes
  one.
- `app/Console/Commands/` holds its own commands, found by `hex.ts`.
- `app/Providers/` holds its service providers.

Its folders are imported by aliases, as Laravel's namespaces are — `#app/…`, `#bootstrap/…`, `#config/…`,
`#database/…`, `#routes/…` — which `package.json`'s `imports` maps to the `.ts` files, for Node and TypeScript alike:
`import { createApp } from "#bootstrap/app"`.
- `tests/Feature/` holds its HTTP tests (`tests/Feature/Auth/` signing in and its kin), which each serve the app on a free port; `tests/Unit/` the rest.
  A test file that uses the database calls `useDatabase(app)`.

Every route under `/api` has a session — kept in the `sessions` table, its id in the `ledger_session` cookie
(`config/session.ts`) — and refuses a request that changes something without the session's CSRF token, as
Laravel's Sanctum does for an SPA on its own origin: `GET /api/csrf-cookie` sets the `XSRF-TOKEN` cookie,
which Ledger sends back as the X-XSRF-TOKEN header (419 without it).

The cache (`config/cache.ts`) keeps values in the `cache` table, and the rate limiter its counts there with them.

Users sign in through the session (`config/auth.ts`, the `web` guard), as the `User` model, which `HexAuth`
names there, so `await request.user()` is a `User`.

Mail (`config/mail.ts`) is written out to the console while developing (`MAIL_MAILER=log`), so a reset link can be followed from
there, or sent to a mail server with `MAIL_MAILER=smtp` and the `MAIL_*` settings of `.env.example`; its links go to
Ledger's pages, at FRONTEND_URL (`http://localhost:5173`, Vite's, unless said).

**Running all of it.** Every mail is queued (`config/queue.ts`): with `QUEUE_CONNECTION=sync`, the default, it's sent in the request
that queues it, which needs nothing set up; with `QUEUE_CONNECTION=database` it waits in the `jobs` table for a worker, so the
request never waits on a mail server and a failed mail is tried again (after 10 seconds, then 60) before it's kept in `failed_jobs`.
For that, once: `npm run hex make:queue-table` if the migrations aren't there, `npm run hex migrate`, and set
`QUEUE_CONNECTION=database`; then `npm run dev:all` runs the server, `queue:work`, `schedule:work` and `websockets:start` side by side. In production they're
four processes under a supervisor (`node server.ts`, `node hex.ts queue:work`, `node hex.ts websockets:start` and `node hex.ts schedule:work` or a cron entry
`* * * * * cd /path/to/app && node hex.ts schedule:run`), each started again if it ends — which is what happens, deliberately, on
an error nothing caught (`Log.handleUncaught()`: logged as critical, exit code 1). `npm run hex queue:failed` lists what failed for
good, `queue:retry all` pushes it again, `schedule:list` shows what's scheduled (`routes/console.ts`); a task marked `onOneServer()` runs on one of several servers that run the schedule,
the first to take its lock in the shared cache. A deploy puts the new code down and runs
`npm run hex queue:restart`: each worker finishes its job and stops, and the supervisor starts it again on the new code (that needs the `database` cache, the default).

Things that happen in the app are events (`app/Events`), and what follows them is written in `app/Providers/AppEventServiceProvider.ts`: an accepted
invitation tells whoever sent it, and a removed member is told so, each by mail and in Ledger's notifications. The listeners (`app/Listeners`) are
queued, so the person acting isn't kept waiting; the notifications (`app/Notifications`) are kept in the `notifications` table, which
`GET /api/user/notifications` reads for the signed-in user (and `POST …/{id}/read`, `POST …/read`, `DELETE …/{id}` change). With
`QUEUE_CONNECTION=sync` they happen in the request; with `database` a worker does them.

Logging (`config/logging.ts`) writes a file for each day, `storage/logs/hex-2026-11-29.log`, the last 14 kept, and the console;
LOG_CHANNEL and LOG_LEVEL change that. Each request gets a line (`POST /api/login 200 198ms`, never its query) and an id, which is the
response's `X-Request-Id` header and is on the record of any error it caused: LOG_REQUESTS=false turns the lines off, LOG_SLOW_REQUESTS is the
milliseconds that make one a warning.

What it answers so far, as Laravel Breeze's API — each answering with the user as `app/Http/Resources/UserResource.ts`
writes them where it answers with one:

- `GET /api/csrf-cookie` — the XSRF-TOKEN cookie.
- Signed out (`guest`; 409 when signed in): `POST /api/register` (201), `POST /api/login` (five wrong tries, then a
  minute's wait), `POST /api/forgot-password` (mailing the link), `POST /api/reset-password`.
- `POST /api/verify-email/{id}/{hash}?expires=…&signature=…` — the confirmation link, signed in or not.
- Signed in (`auth`; 401 otherwise): `GET /api/user`, `POST /api/logout`, `POST /api/email/verification-notification`.

**The push.** Ledger's bell hears a notification the moment it's made, over Hex's WebSocket server (a process of its own, `npm run hex websockets:start`,
on `BROADCAST_PORT`, 7778). Set `BROADCAST_CONNECTION=websockets` in `.env` (the default, `null`, pushes nothing, and Ledger's pages ask now and then instead);
the pages connect to `/ws` on their own origin, which Vite passes on while developing (`LEDGER_WS`, `http://localhost:7778` unless said) and which in
production the reverse proxy must pass through as a WebSocket (`Upgrade`, `Connection: upgrade`) to the same port, ending TLS as it does for the API.
A page may listen to its own user's channel only (`routes/channels.ts`, asked at `POST /api/broadcasting/auth`), and only from `FRONTEND_URL`'s origin.
The server and the app share a secret derived from `APP_KEY` (or `BROADCAST_SECRET`); the queue worker publishes to it, so both need the same one.

**Production.** `deploy/` has everything to run it on one Linux server behind nginx, and `deploy/README.md` is the guide, from an empty machine to a restore drill: systemd units for the four processes,
the nginx and MySQL files, `env.production.example`, `build-release.sh` (a release that needs only Node and MySQL on the server: Hex isn't on a registry, so it's assembled where the code is),
`deploy.sh` (migrates, audits, switches, waits for health, rolls back if it isn't) and `deploy-web.sh`. `npm run hex doctor` says whether the app is set up to run for real, `npm run hex health:check`
whether it's working (`GET /up` and `GET /health` are the same for a monitor), and `backup:run` (nightly, from `routes/console.ts`) dumps the database with `mysqldump`; copy the dumps off the machine.

**Files.** The reports and documents come as files from the API (H43), for anyone in the organisation: `GET /api/organisations/{id}/reports/{report}/export?format=csv|xlsx|pdf` — `profit-and-loss`, `balance-sheet`,
`cash-flow`, `trial-balance`, `general-ledger`, `vat-summary`, `ageing` — with the query the report takes (`period`, `from`, `to`, `as_at`, `compare`, `account`, `side`) and the pages' `summary=1` and `zeros=1`; and
`GET …/invoices/{id}/pdf`, `GET …/credit-notes/{id}/pdf`. What's in a file is what the report's endpoint answers. A PDF's letters outside Helvetica's (ɛ, ɔ, ŋ, ₵) come from a font on the server (`apt-get install
fonts-dejavu-core`, or `PDF_FONT`; `hex doctor` checks). A file is laid out on a thread of its own (H45), so the API answers others meanwhile (`config/exports.ts`: `EXPORT_WORKERS`, `EXPORT_TIMEOUT`, `EXPORT_MEMORY`); a report over 25,000 rows as a PDF (250,000 as a file) is refused with what to do instead. An invoice can be emailed to its customer with its PDF attached: `POST …/invoices/{id}/email` (H44).

