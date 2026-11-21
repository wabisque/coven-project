# hex-project

Ledger's API, on [Hex](../hex-framework). Ledger's front end (`mana-project`) runs on an in-memory stub of
this API, `src/api/stub.ts`, whose calls arrive here one by one.

```sh
npm install
cp .env.example .env
npm run dev        # serves it on APP_PORT, restarting on changes
npm test           # its HTTP tests
npm run typecheck  # TypeScript's check; Node runs the code without building it
npm run hex        # Hex's commands, as Laravel's artisan: `npm run hex migrate`
```

It needs Node 22.18 or later, which runs TypeScript by stripping its types, and Hex beside it, in
`../hex-framework`. It's laid out as a Laravel app is:

- `bootstrap/app.ts` makes the app; `server.ts` serves it; `hex.ts` runs its commands (`npm run hex list`).
- `config/` holds its configuration, read from `.env` with `env()`; `config/config.d.ts` types it.
- `routes/api.ts` declares its routes, under `/api`; `app/Http/Controllers/` answers them.
- `database/migrations/` holds its migrations, which `npm run hex migrate` runs against the database `.env`
  names (MySQL 8), writing the tables' types to `database/tables.d.ts` for the query builder;
  `database/seeders/` its seeders (`npm run hex db:seed`). `npm run hex make:migration create_x_table` makes
  one.
- `app/Console/Commands/` holds its own commands, found by `hex.ts`.
- `app/Providers/` holds its service providers.

Its folders are imported by aliases, as Laravel's namespaces are — `#app/…`, `#bootstrap/…`, `#config/…`,
`#database/…`, `#routes/…` — which `package.json`'s `imports` maps to the `.ts` files, for Node and TypeScript alike:
`import { createApp } from "#bootstrap/app"`.
- `tests/Feature/` holds its HTTP tests, which each serve the app on a free port.

What it answers so far: `POST /api/forgot-password`.
