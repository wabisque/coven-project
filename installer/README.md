# The Coven installer

```sh
npm install -g @coven-js/installer
coven new school-management          # asks what it's to have, then makes it
```

Or without installing anything first: `npx @coven-js/installer new school-management`.

It asks for a **starter kit** — None (the server, health checks, sessions, queue and mail), Auth (+ registering, signing in, password reset, email confirmation, a profile) or Organisations (+ workspaces with
members, roles and invitations) — and any of the **options**: Realtime (a WebSocket server; needs Auth), Backups, Files (PDF, Excel, CSV) and Deployment (systemd, nginx, a deploy script that rolls back). Then it
makes the folder, writes `.env` with a key of its own, and — if you say so — runs `npm install` and makes the database and its tables.

Everything it asks can be said on the command line, so it runs with no one there:

```sh
coven new school-management --kit=organisations --with=backups,files --db=school --migrate -y
```

| | |
|---|---|
| `--name="My School"` | the app's name as people see it (the folder's, unless said) |
| `--kit=none\|auth\|organisations` | the starter kit |
| `--with=realtime,backups,files,deployment` | the options |
| `--db=<name>` | the database's name |
| `--no-install` | don't run npm install |
| `--migrate` | make the database and its tables when installed |
| `--yes`, `-y` | ask nothing: the Auth kit and no options, unless said |
| `--force` | make it in a folder that has things in it |

## How it's made

This folder is part of the starter's own repository: the repository *is* the project a kit and options are laid over, so it runs and is tested as it stands. `kits/<id>/` is each kit's and option's `kit.json` (what it
needs, the lines it adds at the markers — `@coven:providers`, `@coven:routes` — in the files it patches, its `.env` entries) and its `files/` (copied over the project, replacing what's there; `files-if/<other>/` only
when another kit or option is chosen too). `lib/compose.mjs` lays them over; `lib/verify.mjs` makes one combination and installs, typechecks, migrates and tests it; `lib/matrix.mjs` does all forty. `npm pack` copies the
starter and the kits beside the installer (`scripts/prepack.mjs`), so what's published is complete.
