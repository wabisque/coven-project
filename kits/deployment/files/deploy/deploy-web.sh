#!/usr/bin/env bash
# Puts a build of the front end's pages into service on this server: `deploy-web.sh /path/to/dist`, where `dist` is what `npm run build` in mana-project made (index.html, assets/).
# It copies the build to web/releases/<stamp>, checks it has what a build has, and points `current` (which nginx serves) at it, so the switch is one step and the one before stays for
# a roll back: `ln -sfn releases/<name> /srv/coven_starter/web/current`. The files' names have hashes in them: a page open in a browser keeps working against the old API's assets until it's reloaded,
# and the old build's assets stay for the next few deploys (`COVEN_STARTER_KEEP_RELEASES`), so a page that's open doesn't ask for a file that's gone.
set -euo pipefail

dist="${1:?Usage: deploy-web.sh /path/to/dist}"
web="${COVEN_STARTER_WEB:-/srv/coven_starter/web}"
keep="${COVEN_STARTER_KEEP_RELEASES:-5}"
stamp="$(date -u +%Y%m%d%H%M%S)"

[ -f "$dist/index.html" ] || { echo "$dist has no index.html: it isn't a build of the pages." >&2; exit 1; }
[ -d "$dist/assets" ] || { echo "$dist has no assets/: it isn't a build of the pages." >&2; exit 1; }
grep -q "assets/" "$dist/index.html" || { echo "$dist/index.html names no assets: it isn't a build." >&2; exit 1; }

mkdir -p "$web/releases"
cp -R "$dist" "$web/releases/$stamp"
# What a page open in a browser may still ask for: the assets of the builds before, kept beside this one's.
for old in $(ls -1dt "$web"/releases/*/ | sed -n '2,3p'); do
  cp -Rn "$old/assets/." "$web/releases/$stamp/assets/" 2>/dev/null || true
done
ln -sfn "$web/releases/$stamp" "$web/current"
ls -1dt "$web"/releases/*/ | tail -n +"$((keep + 1))" | while read -r old; do rm -rf "$old"; done

echo "The pages are on ${stamp}."
