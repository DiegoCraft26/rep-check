#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

REPO_URL="$(git remote get-url origin)"
npm run build

TMP="$(mktemp -d)"
case "$TMP" in
  /tmp/tmp.*) ;;
  *) echo "Ruta temporal inesperada: $TMP" >&2; exit 1 ;;
esac
trap 'rm -rf -- "$TMP"' EXIT

cp -r dist/. "$TMP/"
touch "$TMP/.nojekyll"
git -C "$TMP" init -q
git -C "$TMP" config user.name "DiegoCraft26"
git -C "$TMP" config user.email "DiegoCraft26@users.noreply.github.com"
git -C "$TMP" add -A
git -C "$TMP" commit -q -m "Deploy rep-check $(date -u +%Y-%m-%dT%H:%M:%SZ)"
git -C "$TMP" branch -M gh-pages
git -C "$TMP" remote add origin "$REPO_URL"
git -C "$TMP" push -f origin gh-pages
echo "Publicado dist/ en $REPO_URL rama gh-pages"
