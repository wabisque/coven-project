# Coven Starter

An API on [Coven](https://github.com/wabisque/coven-framework), made by `coven new`. Node runs the TypeScript itself: there's nothing to build.

## First run

1. **MySQL**: make the database named in `.env` (`DB_DATABASE=coven_starter`) and one for the tests (`coven_starter_testing`, in `.env.testing`):
   `mysql -uroot -e "create database coven_starter; create database coven_starter_testing"` — and if your MySQL user has a password, set `DB_PASSWORD` in both files.
2. `node coven migrate` makes the tables, and writes `database/tables.d.ts`, which types your queries (migrating writes it again whenever a migration changes a table).
3. `npm run dev` serves on http://localhost:3000, restarting as you save. `GET /up` answers `{"status":"ok"}`.
4. `npm test` migrates the test database afresh, then runs every test, each rolled back. `npm run typecheck` checks the types.
5. `node coven db:seed` makes an administrator: `admin@example.test`, with the password `password`.

`node coven` lists every command (`make:model`, `make:migration`, `make:controller`, `make:request`, `make:resource`, `make:command`, `make:policy`, `make:job`, `make:listener`, `make:mail`, `make:middleware`, …, `schedule:list`, `queue:work`, `doctor`, …); `./coven` does too. They're run as `node coven`, not `npm run coven`, which would take flags such as `--seed` for itself. `npm run dev:all` runs the server, the queue worker and the scheduler{{#if realtime}} and the WebSocket server{{/if}} together.

## What's here

| | |
|---|---|
| `routes/api.ts` | The routes, under `/api`. Registering, signing in and out, forgot and reset password and email confirmation are there; yours go where it says. |
| `app/Http/Controllers`, `app/Http/Requests` | Controllers, and the form requests that check what's sent before a controller runs. Make them with `node coven make:controller` and `node coven make:request`. |
| `app/Models`, `database/` | Models, migrations, factories and seeders. |
| `app/Policies`, `app/Http/Middleware`, `app/Rules` | Who may do what to a model, what runs around a route, and validation rules of your own. `node coven make:policy StudentPolicy`, `make:middleware`, `make:rule` write them, and say what's left to do (a policy is registered with `Gate.policies()`, a middleware named with `router.aliasMiddleware()`). |
| `app/Jobs`, `app/Listeners`, `app/Handlers`, `app/Events` | Work for the queue worker (`make:job`), what listens for an event (`make:listener`: a plain one in `app/Handlers`, a queued one with `--queued` in `app/Listeners`, the two folders the worker reads), and the events (`make:event`). The worker refuses a file in `app/Jobs` or `app/Listeners` that isn't a job, which is why a plain listener isn't there. |
| `app/Mail`, `app/Notifications` | Emails and notifications: `make:mail`, `make:notification`. |
| `app/Providers`, `bootstrap/app.ts` | What's registered, and in what order. `make:provider` writes a provider; add it to the list in `bootstrap/app.ts`. |
| `config/` | One file for each part of Coven (`config/config.d.ts` types them: add a line when you add one). Settings come from `.env`. |
| `routes/console.ts` | What the app does on its own, and when (`node coven schedule:list`). |
| `tests/` | Tests, each rolled back, to copy the style of. |
| `app/Mail` | The confirmation and reset emails. `MAIL_MAILER=log` writes them to the console; set `smtp` in `.env` to send. |

## Signing in

`POST /api/register`, `POST /api/login`, `POST /api/logout`, `GET /api/user`, `POST /api/forgot-password`, `POST /api/reset-password` and the confirmation link (`POST /api/verify-email/{id}/{hash}`) are
`AuthenticationController`'s actions, as Laravel's Breeze has them: a session cookie and a CSRF token (`GET /api/csrf-cookie` first), for a front end on the same origin — `npm create mana@latest` makes one that fits. Add `"verified"` to a route group's middleware to make
it wait for a confirmed email.

That is for a front end on the API's own domain. A client elsewhere — another domain, a mobile app, a script — signs in with a personal access token instead (`Authorization: Bearer …`, no cookie, no CSRF
token): add a `token` guard to `config/auth.ts`, `node coven make:token-table` and your own route that calls `Token.create(user, name)` — the framework's README has the whole of it (*API tokens*, under Authentication).

## Uploading files

A form with files (`multipart/form-data`) is read for you: validate the file and keep it in the action that gets it —

```ts
const { photo } = await request.validate({ photo: "required|image|max:2048" });   // max is kilobytes; `image` checks the file's own bytes, not its name

await student.update({ photo_path: await photo.store("photos") });                 // `photos/3f9a….png`, under a name the app makes
```

Files go to `storage/app`, **which nothing serves**: give one back through a route of yours that has checked the user may have it (`return Storage.download(student.photo_path)`). `config/filesystems.ts` names the disks; `config/http.ts`'s `uploads` says how much a request may carry (20 MB, 20 files; set it as low as your largest upload, since a visitor who isn't signed in can send that much). Back up `storage/app`: it holds what users uploaded, and the database doesn't — or keep files in a bucket instead (`FILESYSTEM_DISK=s3` and the `AWS_` keys in `.env`: S3, MinIO, Cloudflare R2, Spaces), which needs no backup of a folder. The framework's README has the rest (*Files: uploads and storage*).

{{#if realtime}}
## Realtime

What happens in the app is pushed to the pages open at the time. The WebSocket server is a process of its own (`node coven websockets:start`, which `npm run dev:all` starts), the pages connect to it at `/ws`, and
they listen on private channels the app signs (`POST /api/broadcasting/auth`; who may listen to what is `routes/channels.ts`). Add `"broadcast"` to a notification's `via()` to push it.

{{/if}}
{{#if backups}}
## Backups

`node coven backup:run` dumps the database with `mysqldump` — compressed, checked, the newest `BACKUP_KEEP` kept in `BACKUP_PATH` — and `routes/console.ts` runs it every night at 02:00. They're on the same machine
as the database: copy them off it. `backup:list`, `backup:clean` and `backup:restore` do what they say.

{{/if}}
{{#if files}}
## Files

PDF, Excel and CSV: build a `Sheet`, give it to `Exporter.make("pdf" | "xlsx" | "csv", sheet, who)` and send what comes back with `Response.download()`. Files are laid out on a worker thread (`config/exports.ts` says how many,
how long and how much memory), so the app answers others meanwhile. A PDF sets letters Helvetica lacks in
a font found on the server (`apt-get install fonts-dejavu-core`); `node coven doctor` says if there is none.

{{/if}}
{{#if deployment}}
## Deployment

`deploy/README.md` is the whole of putting it on a Linux server: systemd units, nginx, MySQL, `deploy/build-release.sh` and `deploy/deploy.sh`, which takes a release back if it doesn't come up healthy.

{{/if}}
## Before you go live

`node coven doctor` checks the production settings (debug off, a Secure cookie, a database user that isn't root, trusted proxies behind nginx, and so on) and says what to change. The framework's own guides:
<https://github.com/wabisque/coven-framework/tree/main/packages/coven#readme>.
