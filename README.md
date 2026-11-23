# hex-project

Ledger's API, on [Hex](../hex-framework). Ledger's front end (`mana-project`) runs on an in-memory stub of
this API, `src/api/stub.ts`, whose calls arrive here one by one.

```sh
npm install
cp .env.example .env    # then set DB_USERNAME and DB_PASSWORD for your MySQL
npm run hex key:generate  # the app's key, in .env's APP_KEY, which signs its links
npm run hex migrate     # makes the tables in DB_DATABASE (hex_ledger), and writes database/tables.d.ts
npm run hex db:seed     # the stub's world: ama@mensah.test and the rest, each with "password"
npm run dev        # serves it on APP_PORT, restarting on changes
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

Mail (`config/mail.ts`) is written out to the console while developing, so a reset link can be followed from
there; its links go to Ledger's pages, at FRONTEND_URL (`http://localhost:5173`, Vite's, unless said).

What it answers so far, as Laravel Breeze's API — each answering with the user as `app/Http/Resources/UserResource.ts`
writes them where it answers with one:

- `GET /api/csrf-cookie` — the XSRF-TOKEN cookie.
- Signed out (`guest`; 409 when signed in): `POST /api/register` (201), `POST /api/login` (five wrong tries, then a
  minute's wait), `POST /api/forgot-password` (mailing the link), `POST /api/reset-password`.
- `POST /api/verify-email/{id}/{hash}?expires=…&signature=…` — the confirmation link, signed in or not.
- Signed in (`auth`; 401 otherwise): `GET /api/user`, `POST /api/logout`, `POST /api/email/verification-notification`.
