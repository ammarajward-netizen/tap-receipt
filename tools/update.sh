#!/bin/bash
# Update this shop to the latest approved version. Never touches wrangler.jsonc, config.json or your secrets.
set -eo pipefail
cd "$(dirname "$0")/.."
die(){ printf '\n\033[31mStopped: %s\033[0m\n' "$*" >&2; exit 1; }
main() {
  FROM=""; FORCE=0
  while [ $# -gt 0 ]; do case "$1" in --from) FROM="$2"; shift 2;; --force) FORCE=1; shift;; *) shift;; esac; done
  [ -f .upstream ] || die "This folder has no .upstream file, so it was not made by setup.sh."
  # Read only the two settings we need from .upstream (never run the file as code).
  SOURCE=$(sed -n 's/^SOURCE=//p' .upstream | head -1); BRANCH=$(sed -n 's/^BRANCH=//p' .upstream | head -1); BRANCH=${BRANCH:-stable}; MODE=$(sed -n 's/^MODE=//p' .upstream | head -1)
  TMP=$(mktemp -d)
  if [ -n "$FROM" ]; then
    [ -f "$FROM/src/version.js" ] || die "$FROM is not an unpacked app folder (no src/version.js)."
    NEWDIR="$(cd "$FROM" && pwd)"
    [ "$NEWDIR" = "$(pwd)" ] && die "That is this same shop folder. Unpack the NEW zip into a different folder and point --from at that."
    # A partial zip (only changed files) would wipe files the app needs: refuse unless every file we have is also in the new folder.
    for f in src/* tools/update.sh tools/setup.sh; do [ -e "$NEWDIR/$f" ] || die "The new folder has no $f. It looks like a partial (update-only) zip. Use the FULL project zip."; done
  elif [ "$MODE" = zip ]; then
    echo "This shop was set up from a zip, so updates are MANUAL."
    echo "Unpack the newer zip, then run:  bash tools/update.sh --from <the unpacked folder>"
    return 0
  else
    command -v gh >/dev/null 2>&1 || die "gh is not installed (brew install gh)."
    gh repo clone "$SOURCE" "$TMP/new" -- --branch "$BRANCH" --depth 1 >/dev/null 2>&1 || die "Could not reach $SOURCE."
    NEWDIR="$TMP/new"
  fi
  ver(){ grep -o "[0-9]\{1,\}\.[0-9]\{1,\}\.[0-9]\{1,\}" "$1/src/version.js" | head -1; }
  OLD=$(ver .); NEW=$(ver "$NEWDIR")
  echo "This shop: $OLD   Latest approved: $NEW"
  if [ "$OLD" = "$NEW" ] && [ "$FORCE" = 0 ]; then echo "Already up to date."; return 0; fi
  echo; echo "What is new:"; awk -v o="## $OLD " 'index($0,o)==1{exit} /^## /{p=1} p' "$NEWDIR/CHANGELOG.md" | head -20
  read -r -p "Update now? (y/n) [y]: " A; [ "${A:-y}" = y ] || { echo "Cancelled."; return 0; }
  rm -rf src && cp -R "$NEWDIR/src" src
  for f in package.json README.md CHANGELOG.md THIRD-PARTY.md LICENSE-square-fonts.txt; do [ -f "$NEWDIR/$f" ] && cp "$NEWDIR/$f" "$f"; done
  rm -rf "$TMP/tools-new" && cp -R "$NEWDIR/tools" "$TMP/tools-new" && rm -rf tools && cp -R "$TMP/tools-new" tools
  git add -A && git commit -q -m "Update to $NEW" || true
  git push -q 2>/dev/null || echo "(Could not push to GitHub; the deploy below still works.)"
  npx --yes wrangler deploy
  echo; echo "Updated to $NEW. Check: open your address followed by /version"
}
main "$@"; exit $?
