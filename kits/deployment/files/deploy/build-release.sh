#!/usr/bin/env bash
# Builds a release of the API that runs on a server with nothing but Node and MySQL: `coven_starter-api-<stamp>.tar.gz`, from this folder: the app's code and what it runs on — Coven, from the
# registry, with only what a server needs (`npm install --omit=dev`), no TypeScript and no test tools. Run it on the machine that builds (yours, or CI):
#
#     deploy/build-release.sh [output-folder]
#
# It refuses to go on if the tests' own APP_KEY or a .env would be packed.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
out="${1:-$here/dist-release}"
stamp="$(date -u +%Y%m%d%H%M%S)"
name="coven_starter-api-$stamp"

command -v node >/dev/null || { echo "node isn't installed." >&2; exit 1; }
command -v npm >/dev/null || { echo "npm isn't installed." >&2; exit 1; }

stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
mkdir -p "$stage/$name" "$out"
target="$stage/$name"

echo "Copying the app…"
for item in app bootstrap config database routes coven.ts server.ts package.json tsconfig.json package-lock.json; do
  [ -e "$here/$item" ] && cp -R "$here/$item" "$target/"
done
# Nothing that belongs to a machine, or to the tests, goes in.
rm -rf "$target/database/tables.d.ts"
find "$target" \( -name '.env*' -o -name '*.test.ts' -o -name '.DS_Store' \) -delete
mkdir -p "$target/storage/logs"
# {{#if backups}}
mkdir -p "$target/storage/backups"
# {{/if}}

echo "Installing what it runs on…"
# `npm ci` when there's a lockfile (the same versions as you tested), `npm install` when there isn't.
if [ -f "$target/package-lock.json" ]; then
  (cd "$target" && npm ci --omit=dev --no-audit --no-fund --silent)
else
  (cd "$target" && npm install --omit=dev --no-audit --no-fund --silent)
fi

# The tests' own key (a .env.testing's) must not be in what's packed of the app; Coven's audit names it to recognise it, so node_modules is left out of this look.
if grep -rqs "dGVzdHMgb25seTogbmV2ZXIgYSBzZXJ2ZXIncyBrZXk=" "$target/app" "$target/bootstrap" "$target/config" "$target/database" "$target/routes" "$target/coven.ts" "$target/server.ts"; then
  echo "The tests' APP_KEY is in the release's own files. Not packing." >&2
  exit 1
fi

echo "$stamp" > "$target/RELEASE"
tar -C "$stage" -czf "$out/$name.tar.gz" "$name"
(cd "$out" && shasum -a 256 "$name.tar.gz" > "$name.tar.gz.sha256")

echo "Built $out/$name.tar.gz ($(du -h "$out/$name.tar.gz" | cut -f1)), and its checksum."
