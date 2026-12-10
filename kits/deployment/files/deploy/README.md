# Running Coven Starter for real

One Linux server, {{#if realtime}}four{{/if}}{{#unless realtime}}three{{/unless}} processes behind nginx, one MySQL{{#if backups}}, nightly backups{{/if}}. This is the whole of it, in the order to do it. Everything here is a file in this folder; nothing depends on
text that isn't in a file. Commands are for Ubuntu 24.04 LTS; Debian is the same, and other systemd distributions differ only in package names.

| Process | Command | What it does | On stop |
| --- | --- | --- | --- |
| `coven_starter-api` | `node server.ts` | the API | stops listening, lets requests finish (25 s), exits |
| `coven_starter-queue` | `coven queue:work` | mail, notifications, listeners | finishes its job, exits |
| `coven_starter-schedule` | `coven schedule:work` | what routes/console.ts schedules | finishes its tasks, exits |
# {{#if realtime}}
| `coven_starter-websockets` | `coven websockets:start` | pushes what happens to open pages | closes connections; pages reconnect |
# {{/if}}

nginx serves the front end's built files, passes `/api`, `/up` and `/health` to the API on 127.0.0.1:3000{{#if realtime}} and `/ws` to the WebSocket server on 127.0.0.1:7778{{/if}}. Open **22, 80 and 443 and nothing else**.

## 1. The server

```sh
sudo ufw allow OpenSSH && sudo ufw allow 'Nginx Full' && sudo ufw enable

# Node: 22.18 or later runs the app's TypeScript as it is. Use the current LTS from NodeSource, or your own build; the units run /usr/bin/node.
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash - && sudo apt-get install -y nodejs
sudo apt-get install -y nginx mysql-server certbot python3-certbot-nginx{{#if files}} fonts-dejavu-core{{/if}}

# The user the app runs as, and where it lives.
sudo useradd --system --create-home --home-dir /srv/coven_starter --shell /usr/sbin/nologin coven_starter
sudo -u coven_starter mkdir -p /srv/coven_starter/api/shared/storage/logs /srv/coven_starter/api/shared/storage/app{{#if backups}} /srv/coven_starter/api/shared/storage/backups{{/if}} /srv/coven_starter/api/releases /srv/coven_starter/web/releases
```

**Uploaded files** are kept in `shared/storage/app`: private to the app's user, never served by nginx, and not in the database or its backups, so **copy that folder off the machine too** (the rsync cron below, with `storage/app` for `storage/backups`), **or keep files in a bucket instead**: `FILESYSTEM_DISK=s3` and the `AWS_` keys in `.env` (private bucket; `config/filesystems.ts` says what the key needs), and there is no folder to copy. The most one upload request may be is `UPLOAD_MAX_BYTES` (20 MB), which nginx's `client_max_body_size` (21m, in `nginx.conf`) is set just above: change both together. While an upload arrives, its file is in `shared/storage/framework/tmp`, and removed when the request has been answered.
# {{#if backups}}

`mysqldump` comes with `mysql-server` (or `mysql-client`): the nightly backup runs it, from the scheduler's process.
# {{/if}}
# {{#if files}}

`fonts-dejavu-core` (a few hundred kilobytes) is what PDFs set the letters Helvetica lacks in (ɛ, ɔ, ŋ, ₵); without a font those print as question marks, and `coven doctor` says so. **Memory for files:**
a file is laid out on a thread of its own, which may take up to `EXPORT_MEMORY` MB (1536 unless set; a PDF of 25,000 rows wants about 1.2 GB), and `EXPORT_WORKERS` (2) of them may run at once, so the API
process can use up to about 3 GB more at its worst. On a server with less than 4 GB set `EXPORT_WORKERS=1`.
# {{/if}}

## 2. The database

Edit `mysql.sql` (a long random password in place of `CHANGE-ME`: `openssl rand -base64 32`), then `sudo mysql < mysql.sql`. The app's user has every right on its database and none on any other, and
connects from this machine only; `coven doctor` warns if you'd rather it were root.

## 3. The environment

```sh
sudo -u coven_starter cp env.production.example /srv/coven_starter/api/shared/.env
sudo chmod 600 /srv/coven_starter/api/shared/.env
sudo -u coven_starter nano /srv/coven_starter/api/shared/.env        # the address, DB_PASSWORD, the mail service, HEALTH_TOKEN
```

`APP_KEY` is made once, now: `echo "base64:$(openssl rand -base64 32)"`, pasted after `APP_KEY=` (a 32-byte key, base64: `doctor` checks it's one). It signs links, so **keep it safe, and never change it** on a running
system: every signed link out in the world stops working. Likewise `DB_PASSWORD` (the one in `mysql.sql`) and `HEALTH_TOKEN` (`openssl rand -hex 16`).

Everything in the file has a comment. The ones that bite: **`TRUSTED_PROXIES=loopback`** (without it every client has the address 127.0.0.1: the login throttle and the log can't tell them apart), **`APP_HOST=127.0.0.1`**
(the API is reached through nginx only), **`SESSION_SECURE_COOKIE=true`**, and `QUEUE_CONNECTION=database` (mail and notifications are sent by the worker, not in the request).

## 4. nginx and the certificate

```sh
sudo cp nginx.conf /etc/nginx/sites-available/coven_starter          # replace example.com in it, three places
sudo ln -s /etc/nginx/sites-available/coven_starter /etc/nginx/sites-enabled/coven_starter
sudo mkdir -p /var/www/certbot
sudo certbot --nginx -d example.com                                # gets the certificate and fills the ssl_ lines in
sudo nginx -t && sudo systemctl reload nginx
```

What the file settles, and the API's settings lean on: TLS ends at nginx; `X-Forwarded-For` has the client's address **added to the end** (what `TRUSTED_PROXIES` reads from the right, so a client can't choose the
address it's logged under); the request's id is made by nginx;{{#if realtime}} `/ws` is passed with its `Upgrade`;{{/if}} the pages get a Content-Security-Policy that allows only their own files, and the API sets its own
(`default-src 'none'`: it only answers JSON). Renewal is certbot's own timer (`systemctl list-timers | grep certbot`).

## 5. The first release

On the machine that builds (yours, or CI), in this project:

```sh
deploy/build-release.sh              # → dist-release/coven_starter-api-<stamp>.tar.gz and its .sha256
# and in your front end's folder: npm ci && npm run build            → dist/
```

The release carries the app's code and Coven from npm with what a server needs (`npm install --omit=dev`, `npm ci` if you've a lockfile — commit one), so the server needs only Node and MySQL. Copy both to the
server (`scp`), then on it:

```sh
sudo cp coven_starter*.service coven_starter.target /etc/systemd/system/ && sudo systemctl daemon-reload
sudo visudo -f /etc/sudoers.d/coven_starter                           # so the deploy can restart the services, and nothing else (sudo matches the arguments exactly):
#   coven_starter ALL=(root) NOPASSWD: /usr/bin/systemctl restart coven_starter-api{{#if realtime}} coven_starter-websockets{{/if}} coven_starter-schedule coven_starter-queue

sudo -u coven_starter ./deploy.sh coven_starter-api-<stamp>.tar.gz           # unpacks, migrates, audits, switches, waits for it to be healthy
```

If the audit fails (it's the first thing that does, if `.env` still has something to fix), `deploy.sh` says what, takes the release away again and leaves everything as it was: fix the `.env` and run it again.
Then the pages, and everything on:

```sh
sudo -u coven_starter ./deploy-web.sh ~/dist                          # → /srv/coven_starter/web/current, which nginx serves
sudo systemctl enable --now coven_starter.target
```

## 6. Is it right?

```sh
cd /srv/coven_starter/api/current
sudo -u coven_starter node coven.ts doctor           # the audit of how it's set up: what's failing, what to look at, and what to do
sudo -u coven_starter node coven.ts health:check     # whether it's working: the database, cache, storage, queue, worker, scheduler{{#if backups}}, backup{{/if}}
curl https://example.com/up                      # {"status":"ok"}
curl https://example.com/health                  # statuses only; add -H "Authorization: Bearer $HEALTH_TOKEN" for the words
```

`doctor` checks what can be checked without being the server's owner: `APP_ENV`, debug, the key, https URLs, the Secure session cookie, trusted proxies, that the API isn't open on every interface, the database (it
answers, isn't root, has a password, nothing pending), the cache, queue and mail not being the development ones, the log level, `.env`'s permissions, the storage folder{{#if files}}, that PDFs have a font{{/if}}{{#if backups}} and that a backup exists{{/if}}.
Failing items end it with 1; `--strict` makes warnings do too. What it can't know: your DNS, your firewall, and whether the mail service's sending domain is verified (**send yourself a password reset**: that's the whole
mail path){{#if realtime}}, and whether the WebSocket works through your proxy (open the app in two browsers and do something that notifies the other: the page should change by itself){{/if}}.

## 7. Deploying again

```sh
# on the build machine
deploy/build-release.sh && scp dist-release/coven_starter-api-*.tar.gz* server:
# on the server
sudo -u coven_starter ./deploy.sh coven_starter-api-<stamp>.tar.gz && sudo -u coven_starter ./deploy-web.sh ~/dist-new
```

`deploy.sh`, in order, stopping at the first thing that goes wrong: checks the checksum; unpacks to `releases/<stamp>`; links in the shared `.env` and `storage`;{{#if backups}} **dumps the database** (with the release that's running);{{/if}}
`migrate --force`; `doctor`; points `current` at the release; restarts the API{{#if realtime}}, WebSocket server{{/if}} and scheduler, and has the queue worker finish its job and restart (`queue:restart`); waits for
`health:check` (60 s) — and **if it isn't healthy, points `current` back and restarts what was running.** A release the audit refuses is never switched to: what's running goes on.

**A roll back doesn't undo migrations.** So write them so the release before runs against them: add a column, deploy, and only in a later release remove what's no longer used.

By hand, to go back one release: `ln -sfn /srv/coven_starter/api/releases/<name> /srv/coven_starter/api/current && sudo systemctl restart coven_starter.target`.
# {{#if backups}}

## 8. Backups

`routes/console.ts` runs `backup:run` every night at 02:00 (the time zone of `APP_TIMEZONE`): `mysqldump` of the database, consistent while the app runs, compressed, checked, the newest `BACKUP_KEEP` kept in
`storage/backups`; `latest.json` beside them says how the last went, and `health` reads it (a dump over 26 hours old, or one that failed, is a warning).

```sh
node coven.ts backup:run               # now
node coven.ts backup:list              # what there is, and how the last went
node coven.ts backup:clean --keep=7
node coven.ts backup:restore [name] --force
```

**They're on the same disk as the database.** A disk that fails takes the data and its backups together, so copy them off the machine — a cron entry for the app's user:

```
15 2 * * * rsync -a --delete-after /srv/coven_starter/api/shared/storage/backups/ backup@other-host:/backups/coven_starter/
30 2 * * * rsync -a /srv/coven_starter/api/shared/storage/app/ backup@other-host:/backups/coven_starter-files/
```

(The second has no `--delete-after`: a file removed by mistake, or by someone who shouldn't, is still on the other host.)
# {{/if}}

## Watching it

`journalctl -u coven_starter-api -f` (and `-queue`, `-schedule`); the app's own log is `storage/logs`. `health:check` is what a monitor should call (`/health` with the token, from your uptime service).
Update the machine with `sudo apt-get update && sudo apt-get upgrade` and reboot when it asks: the units start themselves.
