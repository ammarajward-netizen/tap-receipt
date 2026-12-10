#!/bin/bash
# OWNER ONLY. Run inside the project folder. Copies the app (without wrangler.jsonc / config.json / secrets) to the private
# source repo. "publish.sh" updates its main branch (for testing). "publish.sh stable" also moves `stable`, which new
# shops and update.sh follow. Test on your own shop first, then run it with stable.
# "publish.sh public" is for a PUBLIC copy (AMORE_SOURCE=you/name bash tools/publish.sh public stable): it also adds neutral wrangler.jsonc,
# config.json and .dev.vars.example (from tools/public/) for the Deploy to Cloudflare button. Do not use it on the private source repo.
set -eo pipefail
cd "$(dirname "$0")/.."
die(){ printf '\n\033[31mStopped: %s\033[0m\n' "$*" >&2; exit 1; }
main() {
  STABLE=0; PUBLIC=0; for a in "$@"; do [ "$a" = stable ] && STABLE=1; [ "$a" = public ] && PUBLIC=1; done; [ "${PUBLIC_REPO:-}" = 1 ] && PUBLIC=1
  SOURCE="${AMORE_SOURCE:-$(cat tools/source.txt)}"
  gh repo view "$SOURCE" >/dev/null 2>&1 || gh repo create "$SOURCE" $([ "$PUBLIC" = 1 ] && echo --public || echo --private) >/dev/null || die "Could not create $SOURCE."
  TMP=$(mktemp -d); gh repo clone "$SOURCE" "$TMP/r" >/dev/null 2>&1 || { mkdir "$TMP/r"; git -C "$TMP/r" init -q; git -C "$TMP/r" remote add origin "https://github.com/$SOURCE.git"; }
  cd "$TMP/r"; git checkout -q -B main
  find . -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
  (cd "$OLDPWD" && tar --exclude=.git --exclude=.github --exclude=wt --exclude=node_modules --exclude=.wrangler --exclude=wrangler.jsonc --exclude=config.json --exclude=.dev.vars -cf - .) | tar xf -
  if [ "$PUBLIC" = 1 ]; then  # neutral starting files for the Deploy to Cloudflare button (public copy only)
    cp "$OLDPWD/tools/public/wrangler.public.jsonc" wrangler.jsonc; cp "$OLDPWD/tools/public/config.public.json" config.json; cp "$OLDPWD/tools/public/dev.vars.example" .dev.vars.example
  fi
  V=$(grep -o "[0-9]\{1,\}\.[0-9]\{1,\}\.[0-9]\{1,\}" src/version.js | head -1)
  git add -A && git commit -q -m "Version $V" || echo "(no changes)"
  git push -q -u origin main
  if [ "$STABLE" = 1 ]; then git branch -f stable main && git push -q -f origin stable; echo "Published $V to main and stable."; else echo "Published $V to main only. New shops still get the old stable. Run: bash tools/publish.sh stable"; fi
}
main "$@"; exit $?
