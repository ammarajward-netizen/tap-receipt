#!/bin/bash
# OWNER ONLY. Run inside the project folder. Copies the app (without wrangler.jsonc / config.json / secrets) to the private
# source repo. "publish.sh" updates its main branch (for testing). "publish.sh stable" also moves `stable`, which new
# shops and update.sh follow. Test on your own shop first, then run it with stable.
set -eo pipefail
cd "$(dirname "$0")/.."
die(){ printf '\n\033[31mStopped: %s\033[0m\n' "$*" >&2; exit 1; }
main() {
  SOURCE="${AMORE_SOURCE:-$(cat tools/source.txt)}"
  gh repo view "$SOURCE" >/dev/null 2>&1 || gh repo create "$SOURCE" --private >/dev/null || die "Could not create $SOURCE."
  TMP=$(mktemp -d); gh repo clone "$SOURCE" "$TMP/r" >/dev/null 2>&1 || { mkdir "$TMP/r"; git -C "$TMP/r" init -q; git -C "$TMP/r" remote add origin "https://github.com/$SOURCE.git"; }
  cd "$TMP/r"; git checkout -q -B main
  find . -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
  (cd "$OLDPWD" && tar --exclude=.git --exclude=.github --exclude=wt --exclude=node_modules --exclude=.wrangler --exclude=wrangler.jsonc --exclude=config.json --exclude=.dev.vars --exclude=HANDOFF.md -cf - .) | tar xf -
  V=$(grep -o "[0-9]\{1,\}\.[0-9]\{1,\}\.[0-9]\{1,\}" src/version.js | head -1)
  git add -A && git commit -q -m "Version $V" || echo "(no changes)"
  git push -q -u origin main
  if [ "$1" = stable ]; then git branch -f stable main && git push -q -f origin stable; echo "Published $V to main and stable."; else echo "Published $V to main only. New shops still get the old stable. Run: bash tools/publish.sh stable"; fi
}
main "$@"; exit $?
