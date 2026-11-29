#!/usr/bin/env bash
# Builds a release of Ledger's API that runs on a server with nothing but Node and MySQL: `ledger-api-<stamp>.tar.gz`, from a checkout where hex-framework and hex-project sit side by side.
#
# Why it isn't `npm install` on the server: this project depends on Hex by a path (`file:../hex-framework/packages/hex`), and Hex's packages aren't on a registry. So the release is
# assembled here — the app's code, each Hex package's `build/` and package.json under node_modules/@hex-js, and the one dependency Hex has (mysql2, with its own) — and the server
# only unpacks it. Run it on the machine that builds (your laptop, or CI):
#
#     deploy/build-release.sh [output-folder]        # HEX_FRAMEWORK=/path/to/hex-framework if it isn't beside this project
#
# It builds Hex first, and refuses to go on if that fails or if the tests' own APP_KEY or a .env would be packed.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
framework="${HEX_FRAMEWORK:-$here/../hex-framework}"
out="${1:-$here/dist-release}"
stamp="$(date -u +%Y%m%d%H%M%S)"
name="ledger-api-$stamp"

[ -d "$framework/packages/hex" ] || { echo "hex-framework isn't at $framework: set HEX_FRAMEWORK." >&2; exit 1; }
command -v node >/dev/null || { echo "node isn't installed." >&2; exit 1; }
command -v npm >/dev/null || { echo "npm isn't installed." >&2; exit 1; }

stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
mkdir -p "$stage/$name/node_modules/@hex-js" "$out"
target="$stage/$name"

echo "Building Hex…"
# An incremental `tsc -b`, not `npm run build`, whose first step deletes every package's build/ — which a `tsc --watch` running beside it would be left without.
(cd "$framework" && npx --no-install tsc -b)

echo "Copying the app…"
for item in app bootstrap config database routes hex.ts server.ts package.json tsconfig.json; do
  [ -e "$here/$item" ] && cp -R "$here/$item" "$target/"
done
# Nothing that belongs to a machine, or to the tests, goes in.
rm -rf "$target/database/tables.d.ts" "$target/config/config.d.ts.bak"
find "$target" \( -name '.env*' -o -name '*.test.ts' -o -name '.DS_Store' \) -delete
mkdir -p "$target/storage/logs" "$target/storage/backups"

echo "Copying Hex's packages…"
for package in "$framework"/packages/*/; do
  id="$(basename "$package")"
  [ "$id" = "testing" ] && continue
  [ -f "$package/package.json" ] && [ -d "$package/build" ] || continue
  mkdir -p "$target/node_modules/@hex-js/$id"
  cp "$package/package.json" "$target/node_modules/@hex-js/$id/"
  cp -R "$package/build" "$target/node_modules/@hex-js/$id/build"
done

echo "Installing what Hex depends on…"
external="$(node -e '
  const { readdirSync, readFileSync, existsSync } = require("node:fs");
  const wanted = {};
  for(const id of readdirSync(process.argv[1] + "/packages")) {
    const file = process.argv[1] + "/packages/" + id + "/package.json";
    if(id == "testing" || !existsSync(file)) continue;
    for(const [name, version] of Object.entries(JSON.parse(readFileSync(file, "utf8")).dependencies ?? {}))
      if(!name.startsWith("@hex-js/")) wanted[name] = version;
  }
  console.log(Object.entries(wanted).map(([name, version]) => name + "@" + version).join(" "));
' "$framework")"

if [ -n "$external" ]; then
  mkdir -p "$stage/deps"
  (cd "$stage/deps" && npm init -y >/dev/null && npm install --omit=dev --no-audit --no-fund --silent $external)
  cp -R "$stage/deps/node_modules/." "$target/node_modules/"
fi

# The app's own package.json names Hex by a path that doesn't exist on the server; it's only for `npm run`, so it's trimmed to what the scripts need.
node -e '
  const { readFileSync, writeFileSync } = require("node:fs");
  const file = process.argv[1] + "/package.json";
  const given = JSON.parse(readFileSync(file, "utf8"));
  writeFileSync(file, JSON.stringify({ name: given.name, version: given.version, private: true, type: given.type, engines: given.engines, imports: given.imports, scripts: { start: given.scripts.start, hex: given.scripts.hex } }, null, 2) + "\n");
' "$target"

# The tests' own key (a .env.testing's) must not be in what's packed of the app; Hex's audit names it to recognise it, so node_modules is left out of this look.
if grep -rqs "dGVzdHMgb25seTogbmV2ZXIgYSBzZXJ2ZXIncyBrZXk=" "$target/app" "$target/bootstrap" "$target/config" "$target/database" "$target/routes" "$target/hex.ts" "$target/server.ts"; then
  echo "The tests' APP_KEY is in the release's own files. Not packing." >&2
  exit 1
fi

echo "$stamp" > "$target/RELEASE"
tar -C "$stage" -czf "$out/$name.tar.gz" "$name"
(cd "$out" && shasum -a 256 "$name.tar.gz" > "$name.tar.gz.sha256")

echo "Built $out/$name.tar.gz ($(du -h "$out/$name.tar.gz" | cut -f1)), and its checksum."
