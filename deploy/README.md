# Running Ledger for real

One Linux server, four processes behind nginx, one MySQL, nightly backups. This is the whole of it, in the order to do it. Everything here is a file in this folder; nothing is invented in the
text that isn't in a file. Commands are for Ubuntu 24.04 LTS; Debian is the same, and other systemd distributions differ only in package names.

```
                         ┌────────────── the server ───────────────────────────────────────────┐
 browser ──HTTPS──▶ nginx ─┬─ /            files   /srv/ledger/web/current        (the pages)       │
                         ├─ /api, /up, /health ──▶ 127.0.0.1:7777  ledger-api        (node server.ts)  │
                         └─ /ws ───────────────▶ 127.0.0.1:7778  ledger-websockets (hex websockets:start)
                           ledger-queue     (hex queue:work)   ┐ share MySQL (127.0.0.1:3306)
                           ledger-schedule  (hex schedule:work)┘ and the .env and storage/ of the release
                         └─────────────────────────────────────────────────────────────────────┘
```

| Process | Command | What it does | On stop |
| --- | --- | --- | --- |
| `ledger-api` | `node server.ts` | the API | stops listening, lets requests finish (25 s), exits |
| `ledger-queue` | `hex queue:work` | mail, notifications, listeners | finishes its job, exits |
| `ledger-schedule` | `hex schedule:work` | the nightly backup, token clean-up | finishes its tasks, exits |
| `ledger-websockets` | `hex websockets:start` | pushes notifications to open pages | closes connections; pages reconnect |

## 1. The server

A small one is enough: 2 vCPU and 2 GB for a few organisations. Open **22, 80 and 443 and nothing else**; MySQL (3306), the API (7777) and the WebSocket server (7778) listen on 127.0.0.1 and must stay
unreachable from outside.

```sh
sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable

# Node: 22.18 or later runs the app's TypeScript as it is. Use the current LTS from NodeSource, or your own build; the units run /usr/bin/node.
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash - && sudo apt-get install -y nodejs
sudo apt-get install -y nginx mysql-server certbot python3-certbot-nginx fonts-dejavu-core

# The user the app runs as, and where it lives.
sudo useradd --system --create-home --home-dir /srv/ledger --shell /usr/sbin/nologin ledger
sudo -u ledger mkdir -p /srv/ledger/api/shared/storage/logs /srv/ledger/api/shared/storage/backups /srv/ledger/api/releases /srv/ledger/web/releases
```

`mysqldump` comes with `mysql-server` (or `mysql-client`): the nightly backup runs it, from the scheduler's process. `fonts-dejavu-core` (a few hundred kilobytes) is what PDFs set the letters Helvetica lacks in — ɛ, ɔ, ŋ and ₵ in a customer's name or address; without a font those print as question marks, and `hex doctor` says so.

**Memory for files.** A report as a file is laid out on a thread of its own, which may take up to `EXPORT_MEMORY` MB (1536 unless set; a PDF of 25,000 rows, the most allowed, wants about 1.2 GB), and `EXPORT_WORKERS` (2) of them may run at once, so the API process can use up to about 3 GB more at its worst. On a server with less than 4 GB set `EXPORT_WORKERS=1`; a request that needs more than its thread may have, or longer than `EXPORT_TIMEOUT` (90 seconds, under nginx's 120), is refused with a message to choose a shorter period.

## 2. The database

Edit `mysql.sql` (a long random password in place of `CHANGE-ME`: `openssl rand -base64 32`), then `sudo mysql < mysql.sql`. The app's user has every right on its database and none on any other, and
connects from this machine only; `hex doctor` warns if you'd rather it were root.

## 3. The environment

```sh
sudo -u ledger cp env.production.example /srv/ledger/api/shared/.env
sudo chmod 600 /srv/ledger/api/shared/.env
sudo -u ledger nano /srv/ledger/api/shared/.env        # the address, DB_PASSWORD, the mail service, HEALTH_TOKEN
```

`APP_KEY` is made once, now: `echo "base64:$(openssl rand -base64 32)"`, pasted after `APP_KEY=` (a 32-byte key, base64: `doctor` checks it's one). It signs links and the WebSocket secret, so **keep it with the
backups, and never change it** on a running system: every signed link out in the world stops working. Likewise `DB_PASSWORD` (the one in `mysql.sql`) and `HEALTH_TOKEN` (`openssl rand -hex 16`).

Everything in the file has a comment. The ones that bite: **`TRUSTED_PROXIES=loopback`** (without it every client has the address 127.0.0.1: the login throttle and the log can't tell them apart),
**`SESSION_SECURE_COOKIE=true`**, **`APP_HOST=127.0.0.1`**, **`APP_DEBUG=false`**, and a real `MAIL_*`.

## 4. nginx and the certificate

```sh
sudo cp nginx.conf /etc/nginx/sites-available/ledger          # replace ledger.example in it, three places
sudo ln -s /etc/nginx/sites-available/ledger /etc/nginx/sites-enabled/ledger
sudo mkdir -p /var/www/certbot
sudo certbot --nginx -d ledger.your-domain.example            # gets the certificate and fills the ssl_ lines in
sudo nginx -t && sudo systemctl reload nginx
```

What the file settles, and the API's settings lean on: TLS ends at nginx; `X-Forwarded-For` has the client's address **added to the end** (what `TRUSTED_PROXIES` reads from the right, so a client can't pick
the address it's logged under); the request's id is made by nginx; `/ws` is passed with its `Upgrade`; the pages get a Content-Security-Policy that allows only their own files, and the API sets its own
(`default-src 'none'`: it only answers JSON). That policy was tried against the real pages — twelve of them, signed in, with the WebSocket opening — in a browser: no violations.

Renewal is certbot's own timer (`systemctl list-timers | grep certbot`).

## 5. The first release

On the machine that builds (yours, or CI), with `hex-framework` and `hex-project` side by side:

```sh
cd hex-project && deploy/build-release.sh                       # → dist-release/ledger-api-<stamp>.tar.gz and its .sha256
cd ../mana-project && npm ci && npm run build                  # → dist/
```

Why a build step and not `npm install` on the server: this project names Hex by a path (`file:../hex-framework/…`), and Hex isn't on a registry. The release carries the app's code, each Hex package's `build/` and
the one thing Hex depends on (`mysql2`), so the server needs only Node and MySQL. (Once Hex is published, `npm ci --omit=dev` on the server replaces this.)

Copy both to the server (`scp`), then on it:

```sh
sudo cp ledger*.service ledger.target /etc/systemd/system/ && sudo systemctl daemon-reload
sudo visudo -f /etc/sudoers.d/ledger                           # so the deploy can restart the services, and nothing else (sudo matches the arguments exactly):
#   ledger ALL=(root) NOPASSWD: /usr/bin/systemctl restart ledger-api ledger-websockets ledger-schedule, /usr/bin/systemctl restart ledger-api ledger-websockets ledger-schedule ledger-queue

sudo -u ledger ./deploy.sh ledger-api-<stamp>.tar.gz           # unpacks, migrates, audits, switches, waits for it to be healthy
```

If the audit fails (it's the first thing that does, if `.env` still has something to fix), `deploy.sh` says what, takes the release away again and leaves everything as it was: fix the `.env` and run it again.
Then the pages, and everything on:

```sh
sudo -u ledger ./deploy-web.sh ~/dist                          # → /srv/ledger/web/current, which nginx serves
sudo systemctl enable --now ledger.target
sudo systemctl status ledger-api ledger-queue ledger-schedule ledger-websockets
```

## 6. Is it right?

```sh
cd /srv/ledger/api/current
sudo -u ledger node hex.ts doctor           # the audit of how it's set up: what's failing, what to look at, and what to do
sudo -u ledger node hex.ts health:check     # whether it's working: the database, cache, storage, queue, worker, scheduler, backup
curl https://ledger.your-domain.example/up       # {"status":"ok"}
curl https://ledger.your-domain.example/health   # statuses only; add -H "Authorization: Bearer $HEALTH_TOKEN" for the words
```

`doctor` checks what can be checked without being the server's owner: `APP_ENV`, debug, the key (it knows the tests' own), https URLs, the Secure session cookie, trusted proxies, that the API isn't open on
every interface, the database (it answers, isn't root, has a password, nothing pending), the cache, queue and mail not being the development ones, the log level, `.env`'s permissions, the storage folder
that PDFs have a font for Ghana's letters, and that a backup exists. Failing items end it with 1; `--strict` makes warnings do too.

What it can't know: your DNS, your firewall, whether the mail service's sending domain is verified (**send yourself a password reset**: that's the whole mail path), and whether the WebSocket works through
your proxy (**open Ledger, have someone accept an invitation: the bell should change by itself**).

## 7. Deploying again

```sh
# on the build machine
cd hex-project && deploy/build-release.sh && scp dist-release/ledger-api-*.tar.gz* server:
cd ../mana-project && npm run build && scp -r dist server:dist-new
# on the server
sudo -u ledger ./deploy.sh ledger-api-<stamp>.tar.gz && sudo -u ledger ./deploy-web.sh ~/dist-new
```

`deploy.sh`, in order, stopping at the first thing that goes wrong: checks the checksum; unpacks to `releases/<stamp>`; links in the shared `.env` and `storage`; **dumps the database** (with the release in
service); `migrate --force`; `doctor`; points `current` at the release; restarts the API, WebSocket server and scheduler, and has the queue worker finish its job and restart (`queue:restart`); waits for
`health:check` (60 s) — and **if it isn't healthy, points `current` back and restarts what was running.** A release the audit refuses is never switched to: what's running goes on.

**A roll back doesn't undo migrations.** So write them so the release before runs against them: add a column, deploy, and only in a later release remove what's no longer used. If a migration does something
that can't be undone, the dump it took first is how: `backup:restore` (below).

By hand, to go back one release: `ln -sfn /srv/ledger/api/releases/<name> /srv/ledger/api/current && sudo systemctl restart ledger.target`.

## 8. Backups

`routes/console.ts` runs `backup:run` every night at 02:00 (the time zone of `APP_TIMEZONE`): `mysqldump` of the database, consistent while the app runs, **compressed, checked**, the newest 14 kept in
`storage/backups`; `latest.json` beside them says how the last went, and `health` reads it (a dump over 26 hours old, or one that failed, is a failing check).

```sh
node hex.ts backup:run               # now
node hex.ts backup:list              # what there is, and how the last went
node hex.ts backup:clean --keep=7
node hex.ts backup:restore [name] --force
```

**They're on the same disk as the database.** A disk that fails takes the books and their backups together, so copy them off the machine. Any of these, as the `ledger` user, nightly after the dump:

```sh
# to another server
15 2 * * * rsync -a --delete-after /srv/ledger/api/shared/storage/backups/ backup@other-host:/backups/ledger/
# or to object storage, with rclone configured (an S3-compatible bucket, Backblaze B2, Google Drive …)
15 2 * * * rclone sync /srv/ledger/api/shared/storage/backups remote:ledger-backups
```

Keep **`APP_KEY` and the `.env`** with them, somewhere else again (a password manager): the dump is the data, the key is what makes its signed links and the WebSocket secret still work after a rebuild.

**Try a restore before you need one**, on any other machine with MySQL and the app: `backup:restore --force` loads the newest dump into whatever database its `.env` names. `backup:restore` replaces
the database with the dump; it does nothing without `--force`, checks the file reads back whole first, and takes only a name a backup made (not a path).

## 9. Watching it

* **Is it up:** point an uptime monitor (UptimeRobot, Better Stack, anything) at `https://…/up` for the process and `https://…/health` for the app — it answers **503** when the database, cache or storage fail,
  and 200 with `"status": "degraded"` when something else (a worker that's gone quiet, a backup that's late) needs a look. Alert on a non-200, and on `"degraded"` for longer than an hour.
* **Logs:** `journalctl -u ledger-api -f` (and `-queue`, `-schedule`, `-websockets`); the app's own file is `storage/logs/hex-YYYY-MM-DD.log`, a file a day, the last 14 kept. Each request has a line with its
  id, which is also on the response (`X-Request-Id`) and on its error, so a user's "it didn't work at 14:02" is findable.
* **Failed jobs** (a mail that couldn't be sent three times): `node hex.ts queue:failed`, then `queue:retry all` or `queue:flush`; `health` warns when they pile up.
* **A crash** ends the process with 1, is logged as critical with its stack, and systemd starts it again; more than 8 in two minutes and it stops trying and `systemctl status` says why.

## 10. Updating the machine

`sudo apt-get update && sudo apt-get upgrade` and reboot for kernel updates: `ledger.target` is enabled, so everything starts again, and `curl …/health` says whether it did. Node's minor and patch updates
are routine (`systemctl restart ledger.target` after); for a new major, build the release with the same major you'll run, and read `hex doctor`.

## What was tried, and what wasn't

Tried, in this folder's own tests and by hand: the release was built, unpacked **outside the monorepo** and run (the API, `doctor`, `health:check`, the commands, the headers); `deploy.sh` was run for
real — a first deploy from an empty database, a second with the dump before the migration, and a release the audit refuses, which left what was running alone — with `systemctl` and `sudo` stood in for
and a scratch MySQL; the backup was a real `mysqldump`, loaded back through the real `mysql` into a database that was then the same byte for byte; the pages were served under nginx's own
Content-Security-Policy and used in a browser; the unit files, nginx config, MySQL file and environment template are checked against the app by `tests/Feature/Deploy.test.ts`, so they can't drift.

**Not tried: nginx and systemd themselves**, which weren't on the machine this was built on. The files follow their documentation closely and the app-side facts they depend on are tested — but run
`nginx -t` and `systemd-analyze verify /etc/systemd/system/ledger-*.service` first, and expect to adjust a path or a package name on your distribution. Nor was a certificate issued, mail sent through a
provider, or the app put on the internet: `doctor` and the two checks in step 6 are how to know.
