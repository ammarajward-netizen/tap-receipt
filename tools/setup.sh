#!/bin/bash
# New shop setup for a Mac. Creates the shop's own GitHub repo and Cloudflare Worker, asks for secrets with hidden input.
# Secrets are typed here on your own Mac. They never go into chat or into GitHub.
set -eo pipefail
SOURCE="${AMORE_SOURCE:-$(cat "$(dirname "$0")/source.txt" 2>/dev/null || echo ammarajward-netizen/receipt-app)}"
BRANCH="${AMORE_BRANCH:-stable}"
say(){ printf '\n\033[1m%s\033[0m\n' "$*"; }
die(){ printf '\n\033[31mStopped: %s\033[0m\n' "$*" >&2; exit 1; }
ask(){ local d="$2"; read -r -p "$1${d:+ [$d]}: " REPLY; REPLY="${REPLY:-$d}"; }
need(){ command -v "$1" >/dev/null 2>&1; }

main() {
  say "Step 1 of 6: tools"
  if ! need git || ! need gh || ! need node; then
    if ! need brew; then
      echo "Homebrew (the Mac tool installer) is needed. It will ask for your Mac password once."
      ask "Install it now? (y/n)" y; [ "$REPLY" = y ] || die "Homebrew is needed."
      /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
      eval "$(/opt/homebrew/bin/brew shellenv 2>/dev/null || /usr/local/bin/brew shellenv)"
    fi
    for t in git gh node; do need $t || brew install $t; done
  fi
  gh auth status >/dev/null 2>&1 || { say "Sign in to GitHub (a browser window opens)"; gh auth login; }

  say "Step 2 of 6: your shop"
  ask "Shop name (shown on receipts)"; SHOP="$REPLY"; [ -n "$SHOP" ] || die "A shop name is needed."
  slug=$(printf '%s' "$SHOP" | tr '[:upper:]' '[:lower:]' | sed 's/[^a-z0-9]\{1,\}/-/g; s/^-//; s/-$//')
  ask "Short name for the web address (letters, numbers, dashes)" "${slug:-shop}-receipt"; WNAME="$REPLY"
  printf '%s' "$WNAME" | grep -Eq '^[a-z0-9][a-z0-9-]{0,40}$' || die "Use only small letters, numbers and dashes."
  DIR="$HOME/$WNAME"; [ ! -e "$DIR" ] || die "$DIR already exists. Pick another short name."

  say "Step 3 of 6: copying the app"
  TMP=$(mktemp -d)
  gh repo clone "$SOURCE" "$TMP/src" -- --branch "$BRANCH" --depth 1 >/dev/null 2>&1 || die "Could not copy $SOURCE. Ask the owner to invite your GitHub account."
  mkdir -p "$DIR"; (cd "$TMP/src" && tar --exclude=.git -cf - .) | (cd "$DIR" && tar xf -)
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
  printf 'SOURCE=%s\nBRANCH=%s\n' "$SOURCE" "$BRANCH" > .upstream
  git init -q -b main
  if [ -z "$(git config user.email)" ]; then who=$(gh api user --jq .login); git config user.name "$who"; git config user.email "$who@users.noreply.github.com"; fi
  git add -A && git commit -q -m "New shop: $SHOP"
  say "Step 4 of 6: your private GitHub copy"
  gh repo create "$WNAME" --private --source=. --push >/dev/null || die "Could not create the GitHub repo."

  say "Step 5 of 6: Cloudflare (a browser window opens; press Allow)"
  npx --yes wrangler whoami 2>&1 | grep -qiE "associated with the email|logged in" || npx --yes wrangler login
  npx --yes wrangler deploy 2>&1 | tee "$TMP/deploy.log"
  URL=$(grep -o 'https://[a-zA-Z0-9.-]*workers\.dev' "$TMP/deploy.log" | head -1)
  [ -n "$URL" ] || die "The deploy did not finish. Run: cd $DIR && npx wrangler deploy"

  say "Step 6 of 6: secrets (typed here, never sent to chat)"
  ADMIN=$(openssl rand -hex 12)
  printf '%s' "$ADMIN" | npx --yes wrangler secret put ADMIN_TOKEN >/dev/null
  echo "Square needs a 'Production access token' from your own Square Developer app."
  echo "Square Developer Dashboard > Applications > your app > Credentials > Production. Press Enter to skip and add it later."
  read -r -s -p "Square Production access token (hidden): " SQ; echo
  if [ -n "$SQ" ]; then printf '%s' "$SQ" | npx --yes wrangler secret put SQUARE_ACCESS_TOKEN >/dev/null; fi

  say "Done. Your shop is live."
  echo "Admin page:  $URL/admin"
  echo "Password:    $ADMIN     (save it in a password manager now; it is not stored anywhere else)"
  echo "NFC link:    $URL/r/any"
  echo "Next: open the admin page and follow the Next step card. Press 'Create the webhook for me' once the Square token is added."
  echo "Your files are in $DIR. To update the app later: bash $DIR/tools/update.sh"
}
main "$@"; exit $?
