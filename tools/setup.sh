#!/bin/bash
# New shop setup for a Mac. Creates the shop's own GitHub repo and Cloudflare Worker, asks for secrets with hidden input.
# Secrets are typed here on your own Mac. They never go into chat or into GitHub.
# Normal:   bash setup.sh          copies the app from the private source repo (needs a GitHub account the owner invited)
# From zip: bash tools/setup.sh --here   uses the files in this unpacked folder (no source repo; GitHub only if you want a backup)
set -eo pipefail
HERE=0; for a in "$@"; do [ "$a" = "--here" ] && HERE=1; done
HERE_DIR="$(cd "$(dirname "$0")/.." 2>/dev/null && pwd)"
SOURCE="${RECEIPT_SOURCE:-$(cat "$(dirname "$0")/source.txt" 2>/dev/null || echo ammarajward-netizen/tap-receipt)}"
BRANCH="${RECEIPT_BRANCH:-stable}"
say(){ printf '\n\033[1m%s\033[0m\n' "$*"; }
die(){ printf '\n\033[31mStopped: %s\033[0m\n' "$*" >&2; exit 1; }
ask(){ local d="$2"; read -r -p "$1${d:+ [$d]}: " REPLY; REPLY="${REPLY:-$d}"; }
need(){ command -v "$1" >/dev/null 2>&1; }

ensure_tools(){ # ensure_tools git node ... : installs what is missing through Homebrew
  local missing="" t; for t in "$@"; do need "$t" || missing="$missing $t"; done; [ -z "$missing" ] && return 0
  if ! need brew; then
    echo "Homebrew (the Mac tool installer) is needed. It will ask for your Mac password once."
    ask "Install it now? (y/n)" y; [ "$REPLY" = y ] || die "Homebrew is needed."
    /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
    eval "$(/opt/homebrew/bin/brew shellenv 2>/dev/null || /usr/local/bin/brew shellenv)"
  fi
  for t in $missing; do brew install "$t"; done
}
gh_login(){ ensure_tools gh; gh auth status >/dev/null 2>&1 || { say "Sign in to GitHub (a browser window opens)"; gh auth login; }; }
open_page(){ open "$1" >/dev/null 2>&1 || xdg-open "$1" >/dev/null 2>&1 || true; }  # opens a web page in the browser; silent if it cannot
# Asks Square who owns a token. Prints "name|country" and returns 0 when accepted; returns 1 when refused, 2 when Square could not be reached.
square_check(){
  local out code body
  out=$(printf 'header = "Authorization: Bearer %s"\n' "$1" | curl -sS -m 20 -K - -H "Square-Version: 2024-10-17" -w '\n%{http_code}' https://connect.squareup.com/v2/merchants/me 2>/dev/null) || return 2
  code="${out##*$'\n'}"; body="${out%$'\n'*}"
  [ "$code" = 200 ] || { [ "$code" = 401 ] || [ "$code" = 403 ] && return 1; return 2; }
  printf '%s' "$body" | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{try{const m=JSON.parse(d).merchant||{};console.log((m.business_name||"your Square account")+"|"+(m.country||""))}catch{console.log("your Square account|")}})'
}
cf_account(){ npx --yes wrangler whoami 2>&1 | sed 's/\x1b\[[0-9;]*m//g' | grep -v -E '^\s*$|Getting User|wrangler|update available' | head -14; }
worker_exists(){ local o; o=$(npx --yes wrangler deployments list --name "$1" 2>&1 || true); case "$o" in *"Created:"*) return 0;; esac; return 1; }

main() {
  say "Before we start"
  if [ "$HERE" = 1 ]; then
    [ -f "$HERE_DIR/src/index.js" ] && [ -f "$HERE_DIR/tools/config.template.json" ] || die "Run this from the unpacked app folder: bash tools/setup.sh --here"
    echo "You need one free account: Cloudflare https://dash.cloudflare.com/sign-up  (free plan is enough)."
    echo "GitHub is optional (only if you want a private backup copy of your shop)."
    ask "Do you have a Cloudflare account? (y/n)" y
  else
    echo "You need two free accounts:"
    echo "  1. GitHub     https://github.com/signup  (the owner of the app must invite this account first)"
    echo "  2. Cloudflare https://dash.cloudflare.com/sign-up  (free plan is enough)"
    ask "Do you have both? (y/n)" y
  fi
  [ "$REPLY" = y ] || { echo "Make the account first, then run this again. Nothing was changed."; exit 0; }
  say "Step 1 of 6: tools"
  if [ "$HERE" = 1 ]; then ensure_tools git node; BACKUP=0; else ensure_tools git gh node; gh_login; BACKUP=1; fi

  say "Downloading Cloudflare's tool (wrangler). The first time this can take a few minutes; please wait..."
  npx --yes wrangler --version >/dev/null 2>&1 || true
  say "Step 2 of 6: sign in to Cloudflare (a browser window opens; press Allow)"
  npx --yes wrangler whoami 2>&1 | grep -qiE "associated with the email|logged in" || {
    npx --yes wrangler login || { echo "Cloudflare sign-in did not finish. Opening the Cloudflare page; sign in there, then run this script again."; open_page https://dash.cloudflare.com/login; die "Cloudflare sign-in did not finish."; }
  }
  say "Your shop will be put in this Cloudflare account:"
  cf_account
  ask "Is that the right account? (y/n)" y
  if [ "$REPLY" != y ]; then
    npx --yes wrangler logout >/dev/null 2>&1 || true
    npx --yes wrangler login || die "Cloudflare sign-in did not finish."
    say "Your shop will be put in this Cloudflare account:"; cf_account
    ask "Is that the right account? (y/n)" y; [ "$REPLY" = y ] || die "Nothing was changed. Sign in to the right Cloudflare account and run this again."
  fi

  say "Step 3 of 6: your shop (Square first, so the shop name can come from Square)"
  echo "Square needs a 'Production access token' from your own Square Developer app."
  echo "Opening the Square Developer Dashboard for you: your app > Credentials > Production (not Sandbox)."
  open_page https://developer.squareup.com/console/en/apps
  echo "Press Enter to skip and add it later."
  SQ=""; SQOK=0; SQN=""; SQC=""; tries=0
  while [ $tries -lt 3 ]; do
    tries=$((tries+1)); read -r -s -p "Square Production access token (hidden): " SQ; echo
    [ -n "$SQ" ] || break
    rc=0; SQINFO=$(square_check "$SQ") || rc=$?
    if [ $rc = 0 ]; then SQOK=1; SQN="${SQINFO%%|*}"; SQC="${SQINFO#*|}"; echo "Square accepted the token: $SQN${SQC:+ ($SQC)}"; break
    elif [ $rc = 1 ]; then echo "Square did not accept that token. Check that it is the Production token (not Sandbox) from your own app, then paste it again, or press Enter to skip."
    else echo "Could not reach Square to check it (internet?). The token will be saved anyway; check it on the admin page."; SQOK=2; break; fi
  done
  [ "$SQOK" = 0 ] && SQ=""
  SHOP=""
  if [ "$SQOK" = 1 ] && [ -n "$SQN" ] && [ "$SQN" != "your Square account" ]; then SHOP="$SQN"; echo "Shop name on receipts (taken from Square): $SHOP   (you can change it later on the admin page)"; fi
  if [ -z "$SHOP" ]; then ask "Shop name (shown on receipts)"; SHOP="$REPLY"; [ -n "$SHOP" ] || die "A shop name is needed."; fi
  slug=$(printf '%s' "$SHOP" | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9]\{1,\}/-/g; s/^-//; s/-$//' | cut -c1-30 | sed 's/-$//')
  [ -n "$slug" ] || slug=shop
  if [ "$HERE" = 1 ]; then
    ask "Keep a private backup copy of your shop on GitHub? (y/n)" n
    if [ "$REPLY" = y ]; then BACKUP=1; gh_login; fi
  fi
  GHUSER=""; [ "$BACKUP" = 1 ] && GHUSER=$(gh api user --jq .login 2>/dev/null || true)
  name_free(){ [ -e "$HOME/$1" ] && return 1; [ "$BACKUP" = 1 ] && gh repo view "$GHUSER/$1" >/dev/null 2>&1 && return 1; worker_exists "$1" && return 1; return 0; }
  WNAME="receipt"   # plain and shop-neutral; only if it is taken do we add the shop name, then a number
  if ! name_free "$WNAME"; then
    base="$slug-receipt"; WNAME="$base"; n=1
    while ! name_free "$WNAME"; do n=$((n+1)); WNAME="$base-$n"; [ $n -lt 20 ] || die "Could not find a free short name."; done
  fi
  DIR="$HOME/$WNAME"; echo "Short name for the web address: $WNAME"

  say "Step 4 of 6: copying the app"
  TMP=$(mktemp -d)
  mkdir -p "$DIR"
  if [ "$HERE" = 1 ]; then
    (cd "$HERE_DIR" && tar --exclude=.git --exclude=wt --exclude=tests --exclude='*.command' --exclude='*.bat' --exclude=node_modules --exclude=.wrangler --exclude=wrangler.jsonc --exclude=config.json --exclude=.dev.vars --exclude=.upstream -cf - .) | (cd "$DIR" && tar xf -)
  else
    gh repo clone "$SOURCE" "$TMP/src" -- --branch "$BRANCH" --depth 1 >/dev/null 2>&1 || die "Could not copy $SOURCE. Ask the owner to invite your GitHub account."
    (cd "$TMP/src" && tar --exclude=.git --exclude=wt --exclude=tests --exclude='*.command' --exclude='*.bat' --exclude=wrangler.jsonc --exclude=config.json --exclude=.dev.vars --exclude=.upstream -cf - .) | (cd "$DIR" && tar xf -)
  fi
  cd "$DIR"
  SHOP="$SHOP" node -e 'const fs=require("fs");const c=JSON.parse(fs.readFileSync("tools/config.template.json","utf8"));c.brand.name=process.env.SHOP;fs.writeFileSync("config.json",JSON.stringify(c,null,2)+"\n")'
  cat > wrangler.jsonc <<JSON
{
  "name": "$WNAME",
  "main": "src/index.js",
  "workers_dev": true,
  "rules": [{ "type": "Text", "globs": ["**/*.html"], "fallthrough": true }],
  "compatibility_date": "2025-01-01",
  "durable_objects": { "bindings": [{ "name": "STORE", "class_name": "Store" }] },
  "migrations": [{ "tag": "v1", "new_sqlite_classes": ["Store"] }],
  "vars": {
    "RECEIPT_MAX_AGE_SECONDS": "180",
    "TAGS": {}
  }
}
JSON
  if [ "$HERE" = 1 ]; then printf 'MODE=zip\n' > .upstream; else printf 'SOURCE=%s\nBRANCH=%s\n' "$SOURCE" "$BRANCH" > .upstream; fi
  git init -q -b main
  if [ -z "$(git config user.email)" ]; then
    if [ "$BACKUP" = 1 ]; then who=$(gh api user --jq .login 2>/dev/null || true); git config user.name "${who:-shop}"; git config user.email "${who:-shop}@users.noreply.github.com"
    else git config user.name "Shop owner"; git config user.email "shop@example.invalid"; fi
  fi
  git add -A && git commit -q -m "New shop: $SHOP"
  if [ "$BACKUP" = 1 ]; then gh repo create "$WNAME" --private --source=. --push >/dev/null || die "Could not create the GitHub repo."; fi

  say "Step 5 of 6: putting your shop online"
  URL=""
  for try in 1 2 3; do
    npx --yes wrangler deploy 2>&1 | tee "$TMP/deploy.log"
    URL=$(grep -o 'https://[a-zA-Z0-9.-]*workers\.dev' "$TMP/deploy.log" | head -1)
    [ -n "$URL" ] && break
    # A brand-new Cloudflare account has no "workers.dev" address yet. Wrangler can only ask for one when its output
    # is not piped, so run it once on its own and let it ask you (type y, then any name you like).
    if grep -q 'workers.dev subdomain' "$TMP/deploy.log"; then
      say "One-time Cloudflare step: choose a free address name for your shops"
      echo "Cloudflare will now ask: Would you like to register a workers.dev subdomain? Type y and press Enter,"
      echo "then type any name you like (for example your business name) and press Enter."
      npx --yes wrangler deploy || true
    else break; fi
  done
  [ -n "$URL" ] || die "The deploy did not finish. Run: cd $DIR && npx wrangler deploy"

  say "Step 6 of 6: secrets (typed here, never sent to chat)"
  ADMIN=$(openssl rand -hex 12)
  printf '%s' "$ADMIN" | npx --yes wrangler secret put ADMIN_TOKEN >/dev/null
  if [ -n "$SQ" ]; then printf '%s' "$SQ" | npx --yes wrangler secret put SQUARE_ACCESS_TOKEN >/dev/null; fi

  say "Done. Your shop is live."
  echo "Admin page:  $URL/admin"
  echo "Password:    $ADMIN     (save it in a password manager now; it is not stored anywhere else)"
  echo "NFC link:    $URL/r/any"
  echo "Webhook address (the admin page creates it for you): $URL/webhook"
  say "Checklist"
  echo "  [x] Shop is online"
  echo "  [x] Admin password made"
  if [ -n "$SQ" ]; then echo "  [x] Square token saved"; else echo "  [ ] Square token: not added yet (add it, then press 'Create the webhook for me' on the admin page)"; fi
  echo "  [ ] Admin page > Next step card > press 'Create the webhook for me'"
  echo "  [ ] Admin page > import your shop name, currency and branches from Square"
  echo "  [ ] Test: make a small sale, then tap the NFC tag"
  open_page "$URL/admin"
  command -v pbcopy >/dev/null 2>&1 && printf '%s' "$ADMIN" | pbcopy && echo "(The admin password is copied: paste it on the admin page, then clear your clipboard.)"
  echo "Your files are in $DIR."
  if [ "$HERE" = 1 ]; then
    echo "UPDATES ARE MANUAL for this shop: it was set up from a zip, so it does not follow new versions by itself."
    echo "When you get a newer zip: unpack it, then run:  bash $DIR/tools/update.sh --from <the unpacked folder>"
  else
    echo "To update the app later: bash $DIR/tools/update.sh"
  fi
}
main "$@"; exit $?
