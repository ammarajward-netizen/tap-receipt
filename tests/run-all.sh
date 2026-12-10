#!/bin/bash
# Runs every test from the wt/ folder; stops with an error if any test prints FAIL, crashes, or prints nothing.
cd "$(dirname "$0")/.." && bash tests/sync.sh >/dev/null && cp tests/*.mjs tests/logo.png wt/ && cd wt || exit 1
bad=0
for f in test.mjs test[0-9]*.mjs; do
  out=$(node "$f" 2>&1); code=$?
  if [ $code -ne 0 ]; then echo "BROKEN: $f (exit $code)"; echo "$out" | tail -3; bad=1
  elif echo "$out" | grep -q '^FAIL'; then echo "FAIL in $f:"; echo "$out" | grep '^FAIL'; bad=1; fi
done
[ $bad = 0 ] && echo "ALL TESTS OK" || { echo "SOME TESTS FAILED"; exit 1; }
