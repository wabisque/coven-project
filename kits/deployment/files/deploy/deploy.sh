#!/usr/bin/env bash
# Puts a release of The API into service on this server, as the `coven_starter` user, and takes it back if it doesn't come up:
#
#     deploy.sh /path/to/coven_starter-api-20261129144057.tar.gz
#
# What it does, in this order, stopping at the first thing that goes wrong (`set -e`): checks the tarball's checksum; unpacks it to releases/<stamp>; links the shared .env and storage into
# it; dumps the database; runs `migrate --force`; runs `doctor` and refuses a release the audit finds failing; points `current` at it; restarts the processes (the queue worker by `queue:restart`, which lets it
# finish its job); waits for `health:check` (up to 60 s) — and if it doesn't come up, points `current` back at the release before and restarts those. Migrations aren't undone by a roll back:
# write them so the release before runs against them (add columns, don't rename or drop in the same release).
set -euo pipefail

tarball="${1:?Usage: deploy.sh /path/to/coven_starter-api-<stamp>.tar.gz}"
app="${COVEN_STARTER_APP:-/srv/coven_starter/api}"
keep="${COVEN_STARTER_KEEP_RELEASES:-5}"
node="${NODE:-node}"

[ -f "$tarball" ] || { echo "$tarball isn't there." >&2; exit 1; }
[ -d "$app/shared" ] || { echo "$app/shared isn't there: see deploy/README.md's first-time setup." >&2; exit 1; }
[ -f "$app/shared/.env" ] || { echo "$app/shared/.env isn't there: copy deploy/env.production.example to it and fill it in." >&2; exit 1; }

if [ -f "$tarball.sha256" ]; then
  (cd "$(dirname "$tarball")" && shasum -a 256 -c "$(basename "$tarball").sha256" >/dev/null) || { echo "The checksum doesn't match: the tarball is damaged or was changed." >&2; exit 1; }
  echo "Checksum fine."
fi

name="$(tar -tzf "$tarball" | head -1 | cut -d/ -f1)"
release="$app/releases/$name"
previous="$(readlink -f "$app/current" 2>/dev/null || true)"

[ -e "$release" ] && { echo "$release exists already: it was deployed." >&2; exit 1; }
mkdir -p "$app/releases" "$app/shared/storage/logs"
# {{#if backups}}
mkdir -p "$app/shared/storage/backups"
# {{/if}}
tar -C "$app/releases" -xzf "$tarball"

# What's the server's, not the release's: the environment and the storage (logs, and the dumps of Backups).
ln -sfn "$app/shared/.env" "$release/.env"
rm -rf "$release/storage"
ln -sfn "$app/shared/storage" "$release/storage"

switched=0

roll_back() {
  echo "Rolling back." >&2
  # What was running only needs restarting if it was already told to stop.
  if [ "$switched" = 1 ] && [ -n "$previous" ] && [ -d "$previous" ]; then
    ln -sfn "$previous" "$app/current"
# {{#if realtime}}
    sudo systemctl restart coven_starter-api coven_starter-websockets coven_starter-schedule coven_starter-queue || true
# {{/if}}
# {{#unless realtime}}
    sudo systemctl restart coven_starter-api coven_starter-schedule coven_starter-queue || true
# {{/unless}}
    echo "Back on $previous." >&2
  else
    echo "Nothing was switched: $previous is still in service." >&2
  fi
  rm -rf "$release"
  exit 1
}

cd "$release"

# {{#if backups}}
# A dump first, for the day a migration does something that can't be undone.
if [ -n "$previous" ]; then
  (cd "$previous" && APP_ENV=production "$node" coven.ts backup:run) || echo "The backup before the migration failed; going on, as the nightly one is recent." >&2
fi

# {{/if}}
echo "Migrating…"
APP_ENV=production "$node" coven.ts migrate --force || roll_back

# After the migrations — the audit calls a pending one a failure — and before anything is switched: what it finds failing (debug on, the tests' key, mail going nowhere) is a release that
# isn't put into service, and the one that's running goes on.
echo "Auditing the release…"
APP_ENV=production "$node" coven.ts doctor || { echo "The audit found something failing: fix it (above) and deploy again." >&2; roll_back; }

echo "Switching to ${name}…"
ln -sfn "$release" "$app/current"
switched=1
# {{#if realtime}}
sudo systemctl restart coven_starter-api coven_starter-websockets coven_starter-schedule
# {{/if}}
# {{#unless realtime}}
sudo systemctl restart coven_starter-api coven_starter-schedule
# {{/unless}}
APP_ENV=production "$node" coven.ts queue:restart || true

echo "Waiting for it to be healthy…"
if ! (cd "$app/current" && APP_ENV=production "$node" coven.ts health:check --wait=60); then
  roll_back
fi

# The newest `keep` releases stay, for a quick roll back by hand: `ln -sfn releases/<name> current && sudo systemctl restart coven_starter.target`.
ls -1dt "$app"/releases/*/ | tail -n +"$((keep + 1))" | while read -r old; do rm -rf "$old"; done

echo "Coven Starter is on $name."
