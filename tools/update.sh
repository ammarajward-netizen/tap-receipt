#!/bin/bash
# Update this shop to the latest approved version. Never touches wrangler.jsonc, config.json or your secrets.
set -eo pipefail
cd "$(dirname "$0")/.."
die(){ printf '\n\033[31mStopped: %s\033[0m\n' "$*" >&2; exit 1; }
main() {
  [ -f .upstream ] || die "This folder has no .upstream file, so it was not made by setup.sh."
  . ./.upstream
  command -v gh >/dev/null 2>&1 || die "gh is not installed (brew install gh)."
  TMP=$(mktemp -d)
  gh repo clone "$SOURCE" "$TMP/new" -- --branch "$BRANCH" --depth 1 >/dev/null 2>&1 || die "Could not reach $SOURCE."
  ver(){ grep -o "[0-9]\{1,\}\.[0-9]\{1,\}\.[0-9]\{1,\}" "$1/src/version.js" | head -1; }
  OLD=$(ver .); NEW=$(ver "$TMP/new")
  echo "This shop: $OLD   Latest approved: $NEW"
  if [ "$OLD" = "$NEW" ] && [ "$1" != "--force" ]; then echo "Already up to date."; return 0; fi
  echo; echo "What is new:"; awk -v o="## $OLD " 'index($0,o)==1{exit} /^## /{p=1} p' "$TMP/new/CHANGELOG.md" | head -20
  read -r -p "Update now? (y/n) [y]: " A; [ "${A:-y}" = y ] || { echo "Cancelled."; return 0; }
  rm -rf src && cp -R "$TMP/new/src" src
  for f in package.json README.md CHANGELOG.md THIRD-PARTY.md LICENSE-square-fonts.txt; do [ -f "$TMP/new/$f" ] && cp "$TMP/new/$f" "$f"; done
  rm -rf "$TMP/tools-new" && cp -R "$TMP/new/tools" "$TMP/tools-new" && rm -rf tools && cp -R "$TMP/tools-new" tools
  git add -A && git commit -q -m "Update to $NEW" || true
  git push -q 2>/dev/null || echo "(Could not push to GitHub; the deploy below still works.)"
  npx --yes wrangler deploy
  echo; echo "Updated to $NEW. Check: open your address followed by /version"
}
main "$@"; exit $?
