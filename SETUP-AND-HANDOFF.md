# Receipt app: setup, updates and handoff (v1.39.12)

A self-hosted "tap an NFC card, get the receipt" system for a Square shop. One Cloudflare Worker per shop. No secrets are written in this file: it only says where they go.

**Part 1** is for the owner (plain words). **Part 2** is for another AI or developer who continues the project.

---

# Part 1: for the owner

## Words you will see
- **Shop**: one copy of the app with its own web address, its own Cloudflare Worker and its own private GitHub repo.
- **Source repo**: the one private GitHub repo that holds the approved app code (`ammarajward-netizen/tap-receipt`). It has two branches: `main` (what you are testing) and `stable` (what new shops and updates use).
- **Secret**: a password-like value (admin password, Square token). Typed only into Cloudflare or into the setup script's hidden prompt. Never in chat, email or GitHub.

## A. Set up a new shop (about 15 minutes)
Before you start:
1. The person has a GitHub account, and you have **invited it** to the source repo (GitHub, `tap-receipt`, Settings, Collaborators). They must accept the invite.
2. They have a Cloudflare account (free).
3. They make their own Square app and copy its **Production access token**, using their normal Square login (no separate developer account). Exact clicks are in `README.md`, section "Make your Square app": Applications, big **+**, name, press **Skip** on the two questions (they grant no permissions), Credentials, switch **Sandbox** to **Production**, **Show**, copy. The token is full-access and has no permissions to choose. The script asks for it with hidden input. They can skip it and add it later.

**Easiest way to run the script:** unpack the zip and double-click `Setup (Mac).command` or `Setup (Windows).bat` (updates: `Update (Mac).command` / `Update (Windows).bat` from the newly unpacked folder). macOS may need right-click, Open the first time.
4. They use a Mac (or Windows, see below). If `gh` (GitHub's helper) is missing, the script installs it.

**If they have no GitHub or Cloudflare account yet:** both are free and the script cannot create them for the person (each needs an email check). Order:
1. They sign up at https://github.com/signup and send you their GitHub user name.
2. You invite that user name to the source repo, and they accept the email invite.
3. They sign up at https://dash.cloudflare.com/sign-up (free plan). The first deploy may ask them to pick a free `workers.dev` name; any name is fine.
4. They create their Square developer app (step 3 above), or skip the token for now.
The script asks "Do you have both accounts?" at the start and stops without changing anything if the answer is no.

If they have more than one Cloudflare account, check which one the browser sign-in picks before pressing Allow. The shop is created in that account.

Then, in Terminal (after `gh auth login` once):
```
gh api "repos/ammarajward-netizen/tap-receipt/contents/tools/setup.sh?ref=stable" -H "Accept: application/vnd.github.raw" > ~/setup.sh
bash ~/setup.sh
```
The script asks for the Square token first and takes the shop name from Square (it asks for the name only if the token is skipped). The short web-address name is `receipt`; if that is taken in their GitHub, Cloudflare or folders it becomes `<shop>-receipt`, then `-2`, `-3`, so it never overwrites an existing shop, opens browser windows for GitHub and Cloudflare (press Allow), deploys, and prints the **admin address, an admin password and the NFC link**. Save the password in a password manager at once; it is shown only once.

**On Windows** (PowerShell; scripts added in 1.34.0 and not yet tested on a real Windows computer):
```
gh api "repos/ammarajward-netizen/tap-receipt/contents/tools/setup.ps1?ref=stable" -H "Accept: application/vnd.github.raw" | Set-Content -Encoding UTF8 $HOME\setup.ps1
powershell -ExecutionPolicy Bypass -File $HOME\setup.ps1
```
If it installs Git, GitHub CLI or Node, it asks you to close PowerShell, open it again and run the same command again. Updating later: `powershell -ExecutionPolicy Bypass -File $HOME\<short-name>\tools\update.ps1`.

After that, open the admin address and follow the **Next step** card on Home. When the Square token is in, press **Create the webhook for me**. Then make a small sale: "First notification from Square" turns green.

**Option: set up from a zip (no source repo, no GitHub needed).** For someone who was given the unpacked app folder (for example by email) and has no invite: in that folder run `bash tools/setup.sh --here` (Windows: `powershell -ExecutionPolicy Bypass -File tools\setup.ps1 -Here`). Only a Cloudflare account is needed; GitHub is only asked about as an optional private backup. The shop's `.upstream` file says `MODE=zip`, so **updates are manual** for it (see B).

## B. Update a shop
Open Terminal and run (the folder name is the shop's short name):
```
bash ~/<short-name>/tools/update.sh
```
It shows what is new and asks "Update now?". It never touches the shop's `wrangler.jsonc`, `config.json` or secrets. Afterwards open `<address>/version` to check the number.

## C. Release an update (owner only)
1. Put the new files in your test shop folder. **Merge, never replace folders in Finder.** Use `unzip -o <zip> -d <project folder>`. Replacing the `src` folder in Finder deletes the files that were not in the zip, and the deploy then fails with "Could not resolve ./render.js".
2. Deploy to your own test shop, check `/version` and one real sale.
3. `bash tools/publish.sh` copies it to the source repo's `main`. When happy: `bash tools/publish.sh stable`. Shops only see `stable`.

## D. If something goes wrong
- **Deploy says "Could not resolve ./something.js"**: files are missing (see C.1). Restore from the full project zip, then merge the update.
- **Deploy fails with a name mismatch**: the `name` in `wrangler.jsonc` must equal the Worker's name in Cloudflare.
- **Worker address does not open**: Cloudflare, the Worker, Settings, Domains and Routes, turn on the workers.dev address. (Shops made by `setup.sh` have it on.)
- **Home says notifications are rejected**: the saved signature key does not match Square. Press **Create the webhook for me** again. It makes a new key.
- **"No Square subscription uses this address"**: the token belongs to a different Square app than the webhook. Use the right app's Production token, then press the button.
- **Receipts do not appear after a sale**: Home, Connection details, Check my setup. Fix the first red line.

## E. Never do this
1. Never put `wrangler.jsonc` or `config.json` in a zip or in the source repo. Each shop has its own.
2. Never paste a token or password into chat. Secrets go into Cloudflare or the setup script's hidden prompt.
3. Never make the Google review button depend on the star rating (no review gating).
4. Never replace folders in Finder when updating (see C.1).
5. Do not push to the live repo before the change is proven on a test shop. Every push to repo A also goes live on the relative's shop through the sync.

## F. Clean up a test shop
Delete: its Square webhook subscription (Square Developer Dashboard, Webhooks), its Worker (Cloudflare, Workers & Pages, in the account it was made in), its GitHub repo, and its folder on the Mac.

---

# Part 2: for another AI or developer

## What it is
Cloudflare Worker + one SQLite Durable Object (`Store`), plain JavaScript, no npm dependencies. After a Square payment, the Worker records the sale; an NFC card or QR opens `/r/<tag|locationId|deviceId|any>` which claims the oldest unclaimed sale for that register and shows a branded receipt page. Admin is one file with inline JS.

Read `CHANGELOG.md` for the full release history; the code is the source of truth.

## File map
- `src/index.js` the router only (exports `Store` and the `fetch` handler): tap flow, `/receipt/<id>`, `/event`, `/logo/<id>`, `/version`, `/sales`, `/s/<key>`. The rest lives in:
  - `src/store.js` the `Store` Durable Object (claim queue, time index `rt:`), `getConfig`, hourly maintenance. `src/payment.js` webhook payment handling (`handlePayment`), demo receipt. `src/signup.js` `/signup` and `/feedback`.
  - `src/square.js` Square API helpers (accounts and tokens, locations, customers, loyalty, catalog). `src/vault.js` the Square token saved from the admin (encrypted with a key from `ADMIN_TOKEN`, write-only; `appToken()` = saved token, else the `SQUARE_ACCESS_TOKEN` secret).
  - `src/admin-api.js` the whole `/admin` API and the Square connect callback. `src/auth.js` webhook URL, signature key, admin sign-in. `src/sales.js` Sales page data. `src/logo.js`, `src/pages.js` (sign-in page), `src/util.js` small shared helpers.
  - Every other module imports from these; keep the order util -> square -> store -> the rest so there are no circular imports.
- `src/render.js` customer receipt page and PDF/image export. `src/config-util.js` defaults, sanitisers, labels, layered config (defaults, location, register).
- `src/admin.html` admin panel (Home, Design, Locations, NFC & QR, Customers, Test sale, Settings, setup wizard). `src/sales.html` staff Sales page. `src/qr.js` own QR encoder. `src/icon.js` asset. `src/version.js` version.
- `AI-START-HERE.md` first file an AI should read (points to the helper file and the rules); `README.md` also opens with a pointer to it.
- `tools/AI-SETUP-HELPER.md` instructions for an AI assistant that guides a shop owner through setup or an update (give it to the assistant together with this file).
- `tools/setup.ps1` and `tools/update.ps1`: the Windows (PowerShell) versions of setup and update. Same steps; secrets are saved with `wrangler secret bulk` from a temporary file (piping would add a line break to the secret). Untested on real Windows.
- `tools/setup.sh` new-shop setup. `tools/update.sh` update a shop. `tools/publish.sh` owner publishes to the source repo. `tools/source.txt` source repo name. `tools/config.template.json` starter settings (empty links on purpose).
- `tests/` Node test suites; run them all with `bash tests/run-all.sh`. Not shipped to Cloudflare, and `setup.sh`/`setup.ps1` do not copy them into a shop's own folder (they stay in the project zip and the source repo for developers).
- Not in the repo by rule: `wrangler.jsonc`, `config.json` (every shop has its own). `config.json` is in `.gitignore`; the starter content is `tools/config.template.json`, and `setup.sh` / `setup.ps1` write the shop's own `config.json` from it.

## Environment
Secrets (Cloudflare, type Secret): `ADMIN_TOKEN` (required), `SQUARE_ACCESS_TOKEN` (the app's own Production token; needed for "Create the webhook for me"; since 1.39.0 it can instead be pasted in Admin, Locations, Square token, which wins over the secret), `SQUARE_WEBHOOK_SIGNATURE_KEY` (optional since 1.31.0; if set it always wins and is never changed), `SQUARE_APP_ID`/`SQUARE_APP_SECRET` (only for the multi-account Connect button).
Plain vars in `wrangler.jsonc`: `RECEIPT_MAX_AGE_SECONDS` "180", `TAGS` {}, optional `SQUARE_API`, optional `SQUARE_NOTIFICATION_URL` (older shops; since 1.30.0 it is not needed).

## Webhook behaviour (1.30.0 and 1.31.x)
- `webhookUrl(env, u)` in `src/auth.js`: uses `SQUARE_NOTIFICATION_URL` when set to a real value, otherwise `<request origin>/webhook`. Safe because a forged request still needs the signature key.
- `sigKey(env, store)`: secret `SQUARE_WEBHOOK_SIGNATURE_KEY`, else the key saved in the Store under `meta:sigkey`.
- `POST /admin/api/square-token` (tests the token with `/v2/merchants/me`, then saves it encrypted) and `/admin/api/square-token/remove`; diagnostics only report `tokenSource` (`admin`, `secret`, `none`), never the token.
- `POST /admin/api/webhook/create`: uses the app token (`appToken()`: saved token, else `SQUARE_ACCESS_TOKEN`) (an OAuth-connected account token cannot manage webhooks). Lists `GET /v2/webhooks/subscriptions`; if one has this address it asks `POST /v2/webhooks/subscriptions/{id}/signature-key` for a fresh key (Square cannot show the old key); otherwise `POST /v2/webhooks/subscriptions` (event `payment.updated`) and saves the returned `signature_key`. Refuses if the secret key exists.
- Subscriptions belong to a Square app. A token from another app lists a different set (this caused "No Square subscription uses this address").
- `/admin/api/diagnostics` fields added: `canAutoWebhook`, `sigKeyAuto`, `urlAuto`. Home shows a "Next step" card (`nextStep()` in `admin.html`) until setup is marked done.

## Deploy model
- Old shops (the owner's, and the relative's through `.github/workflows/sync.yml`, which rsyncs repo A and excludes `.git`, `.github`, `wrangler.jsonc`, `config.json`): GitHub to Cloudflare Workers Builds. Every push goes live on both. The sync's secret `TARGET_REPO_TOKEN` is never shared.
- New shops (from `setup.sh`): the shop's own private repo is only a backup. Deploys are `npx wrangler deploy` from the shop's Mac, run by `update.sh`. A GitHub-to-Cloudflare link was not scripted because it needs a hand-made Cloudflare API token.
- Shops made with `setup.sh --here` have `.upstream` = `MODE=zip` and no remote source; `update.sh` then needs `--from <folder>`.
- `update.sh` replaces `src/`, `tools/` and a few top-level files from the `stable` branch; it never writes `wrangler.jsonc` or `config.json`.

## Release process
1. Bump `src/version.js` (`VERSION`, `BUILD_DATE`), `package.json`, add a `CHANGELOG.md` entry, and update the version regex and the `st.version` line in `tests/test9.mjs`.
2. Run all tests: `bash tests/run-all.sh` (it builds `wt/`, a Node copy with rewritten imports, and runs every suite; it must print `ALL TESTS OK`, nothing is filtered out).
3. Deliver ONLY the full project zip `<project-name>-vX.Y.Z-FULL-PROJECT.zip` (no `wrangler.jsonc`, `config.json`, `wt/`). Never a changed-files-only zip: `update.sh --from` replaces `src/` and `tools/` wholesale and refuses a partial folder.
4. Owner tests on a throwaway shop (`bash tools/setup.sh --here` from the unpacked folder), then updates the live repo, then `tools/publish.sh` and later `publish.sh stable`.

## Status
- The live repo (`NFC-Receipt`) and the private source repo (`tap-receipt`, branch `stable`) are updated only when the owner says, after a release is proven on a throwaway shop. Live shops still have `SQUARE_NOTIFICATION_URL` set; it keeps working and can be removed later. Verify `/version` on each shop after an update.
- 1.38.0 prepared the project for a public repo: MIT `LICENSE`, `html2canvas` bundled and served from the shop itself (`/vendor/html2canvas.min.js`, no outside site is contacted), neutral files in `tools/public/` and `publish.sh public` for the Deploy to Cloudflare button (untested on a fresh account). **The repo is still private; the owner decides when it goes public.** Before going public also check: the owner's GitHub name appears in `tools/setup.sh`, `tools/setup.ps1`, `tools/source.txt` and this guide as the default source repo.

## Rules from the owner (do not break)
1. Keep replies short and plain; the owner is not a developer (Mac user, one step at a time with copy-paste commands, short answers like "yes" or a number).
2. Do not change anything unless asked; suggest first. For PDF changes, describe the plan before implementing.
3. Keep the project shop-neutral (it is given to relatives): no business-specific wording in code or defaults.
4. Never ask for secrets in chat.
5. Never include `wrangler.jsonc` or `config.json` in any zip or in the source repo.
6. The Google review button is never review-gated.
7. Do not raise selling the app again (decided no), the Square App Marketplace, loyalty, the 1.21.2 "sales not arriving" mystery, or a domain change unless the owner does. A custom domain `r.<domain>` is a future step: with 1.30.0 the webhook address follows the domain automatically, but the Square subscription must be re-created (press the button).
8. Square cannot create developer apps, keys or OAuth redirects by API; each shop makes its own Square app by hand (about 2 minutes). The Square CLI and MCP server were checked and do not help.

## Pitfalls seen
- Finder "Replace" on a folder deletes files (deploy fails with "Could not resolve ./render.js").
- A name mismatch between `wrangler.jsonc` and the Cloudflare Worker fails the build.
- A new Worker needs its workers.dev address turned on (`workers_dev: true` is set by `setup.sh`).
- The browser sign-in can pick a different Cloudflare account than expected.
- One Square app's token cannot see another app's webhook subscriptions.
- `pkill -f` with its own pattern in the same command kills the shell; run it alone.
- Test mode bypasses the claim queue (latest sale, auto-off after 48 hours).
