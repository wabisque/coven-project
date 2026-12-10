# The Coven installer

```sh
npm install -g @coven-js/installer
coven new school-management          # asks what it's to have, then makes it
```

Or without installing anything first: `npx @coven-js/installer new school-management`.

Every project has the **Auth kit** — the server, health checks, sessions, queue and mail, and registering, signing in, password reset and email confirmation, in one `AuthenticationController`. It asks for any of the **options**: Realtime (a WebSocket server), Backups, Files (PDF, Excel, CSV) and Deployment (systemd, nginx, a deploy script that rolls back). Then it
makes the folder, writes `.env` with a key of its own, and — if you say so — runs `npm install` and makes the database and its tables.

Everything it asks can be said on the command line, so it runs with no one there:

```sh
coven new school-management --with=backups,files --db=school --migrate -y
```

| | |
|---|---|
| `--name="My School"` | the app's name as people see it (the folder's, unless said) |
| `--kit=auth` | the starter kit (the only one; every project has it) |
| `--with=realtime,backups,files,deployment` | the options |
| `--db=<name>` | the database's name |
| `--no-install` | don't run npm install |
| `--migrate` | make the database and its tables when installed |
| `--yes`, `-y` | ask nothing: no options, unless said |
| `--force` | make it in a folder that has things in it |

## Adding an option to a project

A project made without an option can have it later, from the project's folder:

```sh
npx @coven-js/installer add deployment        # or realtime, backups, files; a list: add backups,files
npx @coven-js/installer add files --dry-run   # say what would be added, change nothing
```

It composes the starter with and without the option and gives the project the difference: the option's files the project doesn't have, its lines at the starter's markers (`@coven:providers`…) in the wiring files, its `.env` keys, and any scripts and packages package.json lacks. Adding an option to a project nobody has changed gives the files `coven new --with=<option>` makes.

It never replaces a file the project has. A file of the same name that differs is left, and said; a marker it can't find is said, with the lines to put in by hand; an `.env` value the project sets stays. Lines already standing in front of a marker aren't put in again. `--no-install` and `--no-check` skip `npm install` and the project's `typecheck`, which run when a package is added. It needs what the project was made with, which `coven new` records in `package.json` (`"coven"`); a project without that has it worked out from its files, as `coven upgrade` does.

## Upgrading a project

```sh
cd school-management
npx @coven-js/installer@latest upgrade        # or: coven upgrade, if the installer you have is the newest
```

It moves an existing project to the Coven this installer is made for (`--to=0.4.0` for another; it never goes back), and tells you what to look at. It runs the project's own checks, and changes its `package.json` and nothing else.

1. Points every `@coven-js/*` dependency at `^version` (a `file:` or link one is yours, and left), runs `npm install` and the project's `typecheck` script.
2. Prints what the changelog says between the project's version and the new one that an app may rely on: **Changed**, **Removed**, **Deprecated**, **Security** and any **Upgrading** section — not what was added or fixed.
3. Compares the project with the starter it would make with the same kit and options (read from `package.json`, where `coven new` writes them; worked out from its files for a project made before that, or said with `--kit` and `--with`) and lists the files the starter has and the project lacks, `.env` keys, `package.json` scripts, `imports` and packages it lacks, and the starter's lines that the wiring files (`bootstrap/`, `config/`, `server.ts`, `coven.ts`, `dev.ts`, `tsconfig.json`) don't have. Your own code isn't compared: a project's `app/` and `routes/` are its own. `--keep` leaves the starter it compared with, to `diff -ru` yourself.

`--dry-run` changes nothing; `--no-install` and `--no-check` skip npm's install and the typecheck.

## How it's made

This folder is part of the starter's own repository: the repository *is* the project a kit and options are laid over, so it runs and is tested as it stands. `kits/<id>/` is each kit's and option's `kit.json` (what it
needs, the lines it adds at the markers — `@coven:providers`, `@coven:routes` — in the files it patches, its `.env` entries) and its `files/` (copied over the project, replacing what's there; `files-if/<other>/` only
when another kit or option is chosen too). `lib/compose.mjs` lays them over; `lib/verify.mjs` makes one combination and installs, typechecks, migrates and tests it; `lib/matrix.mjs` does all forty. `npm pack` copies the
starter and the kits beside the installer (`scripts/prepack.mjs`), so what's published is complete.
