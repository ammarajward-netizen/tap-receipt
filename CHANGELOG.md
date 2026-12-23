# Changelog

Check what is live: open `https://YOUR-WORKER/version`, or look next to "Receipt admin" in the admin header.
Each release bumps `VERSION` in `src/version.js`.

## 1.42.0 (2026-12-23)
- **The admin is organised around your Square accounts.** With two or more accounts connected, the admin opens on a list of them. Choosing one opens its own area (Overview, Branches, Look, NFC & QR, Customers, Results, Account settings) with a bar that always says which account you are in and a Switch account button. Each area only shows that account's sales, branches and registers, cards and QR codes, signups, feedback, loyalty members and results (counted from its own registers). The Sales page opens filtered to the account (`/sales?account=<id>`, also on the private link). With one account nothing changes except the new Settings layout.
- **Settings reworked into pages:** Square connection (the one-time Connect setup, the Connect button and the Square token moved here from Locations), Security & links, Brand theme, Defaults for all accounts, Test mode, Backup & move, Legacy links.
- **Brand theme can be used on every account.** On the Brand theme page (the old Design tab), pick what to copy (colours, logo, promo, social links) and set each account to Follow the brand theme or Copy as own. In an account's Look page: follow the brand theme, or copy the look from another account. Business name, address, phone, website and Google review link are never copied.
- **Admin restyled to the Square theme:** theme colours (light and dark), weights 400 and 500 only, black pill buttons, 44px tap targets (36px for compact buttons), round status pills, theme link colour and focus ring. On phones, Settings is a list of rows with a back bar, and the bottom bar scrolls sideways when an account area has many pages.
- Phone check: the admin uses an embedded DM Sans (the SQ Market files are not in the public repo); hover styles only on devices with a mouse; solid bottom bar; tables become stacked rows on phone; unlabeled controls got names; the account bar stays on one line and long names are cut with an ellipsis; tap targets are 44px (36px for small controls); the page no longer scrolls sideways at 320px.
- Admin state now tells each receipt and loyalty member which account they belong to. New test `test44`. Not in this release (planned): statistics counted per account at the source and a separate loyalty rule set per account; until then Results are summed from each account's registers and the stamp card rules stay shared.

## 1.41.1 (2026-12-23)
- **Fixed "Not authorized to list payments for location_id" when reading registers with two Square accounts.** Branches of the account that uses the saved/secret token were read with the other account's sign-in, which Square refuses. Each branch is now read with its own account's token; a branch whose account is not connected is skipped and named (and one failing branch no longer stops the others). The same mix-up is fixed for the Test sale item list. Receipts from webhooks were never affected.

## 1.41.0 (2026-12-23)
- **Several Square accounts, each managed on its own.** Locations tab, each account card now has a **Nickname** (only you see it, shown everywhere) and **Look & details**: business name, tagline, logo, address, phone, website, colours, Google review link, promo and social links. Branches use their account's look first, then your main Design. A branch can now also have its own colours. Single-account shops look exactly as before until a profile is filled in.
- **Link names can no longer collide.** Importing makes link names unique (with several accounts the nickname is added, e.g. `shop-b-main`). A warning shows when two links share a name, and saving clears a later duplicate (the first keeps it, so cards that work today keep working). `any` is reserved.
- **NFC cards & QR codes are grouped by account**, with an optional "all registers of this account" link per account (`/r/<name>`, newest sale of that account only). `/r/any` still works for cards already printed; it is just not offered when several accounts are connected, because it mixes them.
- **Account shown where it matters:** signups and feedback list (and the CSV, with a column that only appears with several accounts; filter with `?account=<id>`), and the Sales page branch name.
- **Fewer leaks between accounts:** WhatsApp country code comes from the sale's own account; the "no sales" alert is checked per account; a sale of a disconnected account is no longer read or added to Square customers with the other account's token; the QR logo fallback stays inside the account.
- Everything new lives in the normal settings, sales and signup records, so the full backup carries it. Test43.

## 1.40.0 (2026-12-23)
- **Move to another Cloudflare account.** Settings → "Move to another Cloudflare account": **Download full backup** (settings, sales, customers, loyalty stamps, feedback, statistics) and **Restore full backup…** on the new deployment. Square connections, the Square token, the webhook key and Cloudflare secrets are deliberately not in the file; set them up again on the new account. New test `tests/test42.mjs`.

## 1.39.13 (2026-12-19)
- **Receipt-page statistics are harder to inflate.** The anonymous `/event` counter now ignores a receipt that was never opened, and one visitor (stored only as a scrambled hash) can add at most 30 counted events an hour. Normal saves and review clicks still count once per receipt, as before.
- **`config.json` is no longer tracked.** It is in `.gitignore` (every shop has its own); the starter content is `tools/config.template.json`, which the setup scripts copy. The tests fall back to `tests/config.base.json` when there is no `config.json`.
- **More tests.** New `tests/test41.mjs` covers the Square webhook (signature checks, replay, bad body), the `/event` counter, and the signup and feedback forms.

## 1.39.12 (2026-12-15)
- **Neutral examples and test data.** The README and the admin hints no longer use place names from any real shop (example link names are now `main` and `branch2`, the timezone hint is `Europe/London`). Test data, comments and the setup variables `RECEIPT_SOURCE` / `RECEIPT_BRANCH` were renamed the same way. Behaviour is unchanged.

## 1.39.11 (2026-12-14)
- **Security audit follow-up.** (1) Guessing the admin token through the `Authorization: Bearer` header now counts toward the same lockout as the sign-in form (5 wrong = 15 minutes, per address). Before, only the form was limited. (2) Sign-in cookies now carry their time and are refused after 7 days on the server, and **Sign out now cancels every signed-in device** (before, it only cleared your own browser). After updating, everyone signs in once more.
- **Square's SQ Market font taken out of the public version.** The font files say they belong to ARS Type (all rights reserved), so the Apache licence on Square's website repository could not be relied on. `src/fonts.js` is now an empty placeholder here (the font route returns 404 and pages use Inter or the device font). The owner keeps the real `src/fonts.js` only in their own live repo and leaves it out when copying updates (`--exclude src/fonts.js`). `LICENSE-square-fonts.txt` deleted; `THIRD-PARTY.md` updated.
- README licence line now says in plain words that the app is provided as is, with no warranty.
- New test `test40` (lockout via Bearer, session expiry, sign out).

## 1.39.10 (2026-12-13)
- **Deploy to Cloudflare button tried for real.** It deployed fine, but the Worker's `workers.dev` address starts switched OFF, so nothing opened. The README now lists the steps: turn the address on (Worker, Settings, Domains & Routes), open `/admin`, then create the webhook and import from Square. Also noted: the Worker is always called `receipt`. The app itself did not change.

## 1.39.9 (2026-12-13)
- **One repo, ready for going public.** The private source repo `receipt-app` is renamed to **`tap-receipt`** (scripts, README and guide updated). `bash tools/publish.sh stable` now also puts the neutral starter files (`wrangler.jsonc`, `config.json`, `.dev.vars.example`) in that repo and fills the "Deploy to Cloudflare" button with its name; the setup and update scripts ignore those files. The repo stays PRIVATE; making it public is one button on GitHub. The app itself did not change.

## 1.39.8 (2026-12-11)
- **Plain message pages fit phone screens.** The small "waiting" and message pages (for example after connecting Square) now use the real visible screen height, so they no longer scroll a little when the phone's address bar is showing.
- **Admin buttons no longer select their text** on a long press, like the buttons on the other pages.
- **Warning when the Square token stops working.** If Square refuses the token during a sale, the admin's "needs attention" list shows "Square token stopped working" (and, if you set a phone alert link in Settings, one phone alert is sent). It clears itself when Square accepts the token again, when you paste a new token, or when the setup check passes. New check: test39.

## 1.39.7 (2026-12-11)
- **No default tagline.** New shops no longer start with the sample tagline "Good things, every day." (the tagline is empty until you type one in the admin page).
- **Windows setup carries on after installing git/node.** It now reloads the program list instead of asking you to close the window and run it again, so Cloudflare's tool (wrangler) is downloaded in the same first run.

## 1.39.6 (2026-12-11)
- **Windows launchers work from a shared folder.** Opening `Setup (Windows).bat` from a folder shared by a Mac (Parallels, `\\Mac\Home\...`) failed: cmd cannot use such "UNC" paths. The launchers now use `pushd`, which maps the folder to a drive letter. Still easiest: copy the unzipped folder to the Windows Desktop first.

## 1.39.5 (2026-12-11)
- **New-account address step, second try.** The Cloudflare page that 1.39.4 opened gave "404 page not found". Wrangler asks for the workers.dev name itself, but only when its output is not piped. Setup now runs the deploy once on its own so wrangler asks you (type y, then a name), then deploys again to capture the address. No web page needed. Windows and Mac.

## 1.39.4 (2026-12-11)
- **Setup handles a brand-new Cloudflare account.** On the first real Windows run, Step 5 stopped with "You need to register a workers.dev subdomain" (a new account has no address yet, and wrangler cannot ask in the script). Setup now opens the Cloudflare page, waits for you to pick a name, and retries the deploy (up to 3 times). Windows and Mac scripts.

## 1.39.3 (2026-12-11)
- **Setup no longer looks stuck.** Cloudflare's tool (wrangler) is now downloaded right after git and node in Step 1, with a clear "please wait" message. Before, the silent first-time download happened at Step 2 and looked frozen for 1-2 minutes. Both `setup.ps1` (Windows) and `setup.sh` (Mac).

## 1.39.2 (2026-12-11)
- **Windows setup fixed.** The first real Windows run of `tools/setup.ps1` stopped at once with "Missing closing ')' ... NameTaken" (line 123): Windows PowerShell does not allow `( command; command )` inside an expression. Replaced by a small `GhRepoExists` helper. Both Windows scripts now also switch on TLS 1.2 (older Windows PowerShell cannot reach Square otherwise).
- New test38: a small PowerShell "mistake finder" (no PowerShell needed) that checks `setup.ps1` and `update.ps1` for `( ; )` and PowerShell-7-only syntax (`&&`, `||`, `??`, `?.`, `-AsPlainText`). Checked against the broken 1.39.1 file: it flags line 123. This is a safety net, not a replacement for running the script on Windows: the rest of `setup.ps1` has still not been run end to end.

## 1.39.1 (2026-12-11)
- **Cash refund reason, second try.** A real cash refund showed the REFUNDED stamp and amount but no "Reason · date" line (the order carried no refund details). When no reason or date is found, the app now also asks Square for its list of refunds for that payment (`GET /v2/refunds`, matched by payment id) and uses that. Read-only; if Square lists nothing the receipt looks the same as before. NOT yet proven on a real cash refund.
- **Admin, Settings, "Check a refund":** opens `/admin/api/refund-peek`, which shows (read-only, no secrets) the refund-related facts Square holds for the newest refunded sale (or `?id=<payment id>`): payment, order refunds/returns/tenders, Square's refund list, and what the receipt stored. Use it if the reason line is still missing.
- Test37.

## 1.39.0 (2026-12-11)
- **Square token in the admin.** Locations tab, new "Square token" card: paste a new Production token, it is tested with Square first (a wrong one changes nothing), then saved encrypted (AES-GCM, key from `ADMIN_TOKEN`). The page can never read it back. A saved token wins over the `SQUARE_ACCESS_TOKEN` secret; "Remove saved token" goes back to the secret. If `ADMIN_TOKEN` is changed the saved token is ignored (the secret is used) and the card asks to paste it again. After saving, the app tells you if the Square app behind the token has no webhook for this shop yet. New file `src/vault.js`, new test36.
- **Faster lookups.** A time index of real sales (`rt:<time>:<id>`) means a tap reads only the last few minutes of sales and the Sales page reads only the newest 700, not every stored receipt. The index is written when a sale is first seen, built once from existing receipts on the first Sales page visit after the upgrade, and cleaned up with retention. The admin Home page and the hourly housekeeping still read everything on purpose. New test35.
- **`src/index.js` split into smaller files** (no behaviour change): `util.js`, `pages.js`, `logo.js`, `square.js`, `store.js`, `auth.js`, `sales.js`, `payment.js`, `signup.js`, `admin-api.js`, `vault.js`; `index.js` is now only the router. `tests/sync.sh` converts every `src/*.js`.

## 1.38.1 (2026-12-10)
- Double-click launchers in the project folder: `Setup (Mac).command`, `Update (Mac).command`, `Setup (Windows).bat`, `Update (Windows).bat`. They run the same scripts as before; the update ones ask which shop (drag its folder in, or press Enter for the default `receipt`). They are not copied into a shop's own folder.
- README and guide now have the exact click-by-click steps for making the Square app and token (normal Square login, press Skip on the two questions, switch Sandbox to Production), and say plainly that there are no permissions to choose.
- New test34.

## 1.38.0 (2026-12-10)
Preparation for a public repository (the repo stays private until the owner decides).
- The picture-saving library (html2canvas 1.4.1, MIT) is now bundled and served from the shop itself at `/vendor/html2canvas.min.js`. "Save image" no longer contacts cdnjs, and the missing integrity check is gone with it.
- Added the MIT `LICENSE`, and the html2canvas notice in `THIRD-PARTY.md`.
- Added `tools/public/` (neutral wrangler.jsonc, config.json and secret names) and `publish.sh public` for a public copy with the "Deploy to Cloudflare" button. README explains the button (not yet tried on a fresh account).
- The Settings icon is now a gear (it looked like a sun), in the admin menu and on the Sales page.
- New test33.

## 1.37.6 (2026-12-10)
- New shops no longer get the `tests/` folder (Mac and Windows setup). Tests stay in the project zip and the source repo for developers. Updating a shop never copied them.

## 1.37.5 (2026-12-10)
- Admin dark mode fixed: card borders, the sidebar divider, table lines and the green/blue status chips were still light-mode colours, so they glowed white on dark grey. They now follow the theme (faint grey lines like Square's dashboard).

## 1.37.4 (2026-12-10)
- Dark mode of the admin, Sales and sign-in pages now uses a soft dark grey with slightly different card shades (like Square's own dashboard) instead of pure black. The Auto / Light / Dark switch is unchanged.
- Cleanup: removed the old HANDOFF.md stub, one-off screenshot scripts and manual mock servers from `tests/` (the real tests and `run-all.sh` stay), and brought the handoff guide up to date.

## 1.37.3 (2026-12-10)
- Setup (Mac and Windows): asks for the Square token first and takes the shop name from Square, so it no longer asks for the name when Square already knows it (it still asks if you skip the token).
- Setup: the default web address name is now just `receipt` (shop-neutral). Only if that is taken does it add the shop name, then a number. The address ends in your Cloudflare account name, which setup cannot change.
- Admin Registers: registers are now read from Square's sales of the last 90 days, so they can be named before the next sale. New button "Find registers from Square"; "Import everything from Square" does it too. A register that has never made a sale in 90 days still appears after its first sale.
- New test32.

## 1.37.2 (2026-12-09)
- Phone polish on the receipt page and Sales page: no grey flash when tapping buttons, no tap delay, content stays clear of the notch and home bar, the browser bar colour matches the page.
- Sales page search box is now 16px on phones, so iPhones no longer zoom in when you tap it.
- Sales page uses the real visible screen height on phones (no overflow under the address bar).
- `/version` build date corrected.
- Not changed: the picture-saving tool still loads from cdnjs without an integrity check (planned for 1.38.0: self-host it).

## 1.37.1 (2026-12-07)
- `update.sh` / `update.ps1`: refuse a folder that is missing files the shop has (a partial "changed files only" zip would have wiped needed files). Always use the FULL project zip with `--from`.
- Fixed in 1.37.0's update.sh: zip-made shops are again told "updates are manual" when run without `--from`.
- Phone numbers: Italy (and San Marino/Vatican) keep the 0 after the country code; numbers starting with 00 become +. The shop's own WhatsApp button follows the Square country instead of a fixed 94.
- A Square answer with an empty order no longer wipes a saved receipt's items and tax.
- `TAGS` set to `null` no longer breaks taps. A failed feedback save can be retried. Old login-failure counters are cleaned up.
- Receipt "Save image": buttons show they are busy, a stalled download times out after 15 seconds.
- Admin Locations rows no longer overflow on a phone.
- Tests: removed the hidden-failure filter from `run-all.sh`, fixed the loyalty assertion in test3, test4 now asserts; new test31.

## 1.37.0 (2026-12-04)
- Receipt page no longer waits for the picture-saving tool; it loads only when someone taps Save (and shows a message if it cannot).
- Signup and feedback forms: one entry per person per receipt, a small hourly limit per visitor, feedback stars limited to 0-5.
- Loyalty minimum now works for any currency (yen, dinar, etc.), not only two-decimal ones.
- "Forever" retention is now honestly labelled: the newest 3,000 receipts are kept. README updated.
- Receipts: a missing quantity shows 1; an order with both added and included tax shows both correctly.
- Receipt pages are hidden from search engines (`noindex`, `/robots.txt`).
- The "mark as sent" action uses the same safety check as other admin actions.
- Slow Square calls now time out after 10 seconds instead of hanging.
- Background cleanup retries in about 5 minutes if it fails (before: an hour) and tidies spam counters.
- update.sh reads `.upstream` as plain text instead of running it; setup.sh excludes shop files when copying from the source repo.
- Docs: removed the manual route that could not work; HANDOFF.md is now a short pointer.

## 1.36.0 (2026-12-04)
- Setup scripts (Mac and Windows): open the Square Developer page for you, test the Square token as soon as it is typed (wrong token or Sandbox token is caught), show which Cloudflare account will be used and ask to confirm, and finish with a checklist, opening the admin page and copying the admin password.
- Windows `-Here` without GitHub no longer tries to use GitHub.
- Admin: "Import everything from Square" button (shop name, address, phone, website, all active branches); the shop currency is also taken from Square.
- Staff sales page: phone numbers follow the shop's country from Square (dialing code list built in); no fixed 9 or 10 digit rule; the Country code box in the admin is now optional. Sales-page and test-sale money handle any currency.

## 1.35.2 (2026-12-04)
- Opening the plain shop address now shows a friendly "your receipt is a tap away" page instead of "not found" (nothing private, hidden from search engines).
- Admin login lockout is now counted per visitor address, so someone guessing wrong cannot lock the owner out.
- A mistake in the `TAGS` setting no longer breaks every tap.
- If a sale cannot be saved, the webhook now answers with an error so Square retries it (before, it said "ok" and the receipt could be lost). A later hiccup when reading the order no longer wipes items and tax already saved.
- Update scripts refuse to run when pointed at the shop's own folder (they would have deleted `src`).
- Tests: `bash tests/run-all.sh` runs all of them and reports any failure or crash; fixed a test that crashed on a wrong path.

## 1.35.1 (2026-11-27)
- The link to the Square Developer Dashboard (https://developer.squareup.com/console/en/apps) is now shown where people are told to find their Production access token: the setup scripts, the README, the guide, the AI helper file and the "Where do I find these?" help on Home.

## 1.35.0 (2026-11-27)
- Setup from a zip: `tools/setup.sh --here` (Windows: `tools\setup.ps1 -Here`) uses the files in the unpacked app folder instead of downloading them from the private source repo. Only a Cloudflare account is needed; GitHub is optional (asked as "keep a private backup?"). The script and the guide say clearly that such shops update manually.
- `tools/update.sh --from <folder>` (Windows: `update.ps1 -From <folder>`) updates a shop from an unpacked newer zip. A zip-made shop run without `--from` just explains that updates are manual.
- Guide, README, AI-START-HERE and the AI helper file updated. No change to the running app.

## 1.34.2 (2026-11-27)
- `README.md` now opens with the one-script setup (Mac and Windows) and a notice for AI assistants; the by-hand steps moved under "Manual route" and now use the "Create the webhook for me" button. New `AI-START-HERE.md` in the main folder tells an AI to use the scripts and keep the rules. Documentation only.

## 1.34.1 (2026-11-27)
- Setup scripts (Mac and Windows) ask only for the shop name and work out the short web-address name themselves. If the name is taken (a folder, a GitHub repo or a Cloudflare Worker in that account) they add `-2`, `-3`, so an existing shop is never overwritten.
- They also ask at the start whether the person has a GitHub and a Cloudflare account, show the sign-up links, and stop without changing anything if not. Cloudflare sign-in now comes before the shop is named.
- Guide and AI helper updated. No change to the running app.

## 1.34.0 (2026-11-27)
- Windows versions of the shop scripts: `tools/setup.ps1` and `tools/update.ps1` (PowerShell). Same steps as the Mac scripts. Not yet tested on a real Windows computer.
- `tools/setup.sh`: sets a git name and email when the computer has none, so the first save does not fail on a fresh Mac.
- Guide and AI helper file updated. No change to the running app.

## 1.33.3 (2026-11-27)
- New `tools/AI-SETUP-HELPER.md`: instructions so an AI assistant can walk a shop owner through setting up or updating a shop (one step at a time, no secrets in chat, never overwrite `wrangler.jsonc` or `config.json`). Guide updated. No code change.

## 1.33.2 (2026-11-26)
- New `SETUP-AND-HANDOFF.md`: Part 1 for the owner (set up a shop, update a shop, release, what to do if something goes wrong, never-do rules, clean up), Part 2 for another AI or developer (file map, webhook behaviour, deploy model, release process, rules, pitfalls). It replaces `HANDOFF.md`. No code change.

## 1.33.1 (2026-11-26)
- Starter settings for new shops (`tools/config.template.json`) no longer contain placeholder links: no Google review link, no social links, no promo. A new shop's receipt shows none of these until the owner adds real ones, and "Reviews & links" in setup only ticks once a real review link is added. Existing shops are not affected.

## 1.33.0 (2026-11-26)
- New `tools/` folder with three Mac scripts (nothing changes in the running app):
  - `setup.sh` sets up a new shop in one go: installs missing tools, signs in to GitHub and Cloudflare, copies the app from the source repo (`stable` branch), writes that shop's own `wrangler.jsonc` and `config.json`, creates a private GitHub repo, deploys, and asks for the admin password and Square token with hidden input.
  - `update.sh` updates a shop to the latest approved version. It never touches `wrangler.jsonc`, `config.json` or secrets.
  - `publish.sh` (owner only) copies the app, without any shop files, to the private source repo and moves `stable` when you say so.
- Shops made by `setup.sh` get the Worker address turned on automatically (`workers_dev`).

## 1.32.0 (2026-11-26)
- Home now has a "Next step" card while a shop is still being set up. In plain words it names the first thing not done yet (add the Square token, register the webhook with one click, make a small sale, name the shop, name the registers, try a receipt, write the NFC cards) and gives a button for it. It disappears after "Go live". Home now runs the setup check by itself while setup is unfinished.

## 1.31.1 (2026-11-25)
- "Create the webhook for me" now also appears when Square has no subscription for this address even though a key is saved (for example after switching to a token from another Square app). Pressing it makes a new subscription and replaces the saved key.

## 1.31.0 (2026-11-25)
- New button "Create the webhook for me" (Home checklist and Setup wizard). With the SQUARE_ACCESS_TOKEN secret in place, it registers this app's address in Square (event payment.updated) and saves the signature key inside the app, so you no longer copy the key from Square into Cloudflare. If the webhook already exists it asks Square for a fresh key. A SQUARE_WEBHOOK_SIGNATURE_KEY secret, when present, still takes priority and is never changed.

## 1.30.0 (2026-11-25)
- Setup is shorter: the app now works out its own webhook address, so you no longer have to edit `SQUARE_NOTIFICATION_URL` in `wrangler.jsonc` and redeploy. Use `<your address>/webhook` in Square. Shops that already have `SQUARE_NOTIFICATION_URL` set keep working unchanged (it is used when present). The admin checklist text was updated to match.

## 1.29.1 (2026-11-22)
- Refunds: when Square does not send a refund number with the payment (seen on a cash refund), the refund reason and date are now taken from the sale's order record, so the "Reason: ... · date" line still shows. Nothing changes for refunds that already worked.

## 1.29.0 (2026-11-22)
- New optional "Chat with us on WhatsApp" button on the receipt page (Settings → WhatsApp message → tick the box; off by default). It opens the WhatsApp app straight to the shop's number from Design → Brand (no ready-made message); if the app doesn't open, the wa.me web link opens instead. Numbers starting with 0 get the country code added.

## 1.28.5 (2026-11-18)
- QR codes: the Copy link / SVG / PNG buttons no longer spill out of the card; they wrap, are centred and all look the same.

## 1.28.4 (2026-11-18)
- QR codes: new PNG button next to SVG. It downloads a large (1600 px) PNG with a transparent background, ready to place on any design. (Dark modules on a dark background will not scan, so use it on light backgrounds.)

## 1.28.3 (2026-11-17)
- Refunds: the receipt page, the saved image and the PDF now show the refund reason and date (for example "Reason: Cancelled Order · 14 Nov 2026, 22:25"), the same as Square's own refund receipt. Taken from Square's refund record when the refund arrives.

## 1.28.2 (2026-11-17)
- PDF on iPad / Safari: another attempt at the blank second page. One-page PDFs now print with no page margin and a plain block layout (the page margins are only used by multi-page PDFs).
- iPhone / iPad no longer turns the shop's phone number in the PDF into a blue underlined link.

## 1.28.1 (2026-11-17)
- Refunds: in the PDF the "Refunded" line now sits under the Total (it was above it, which looked wrong), in red. A fully refunded sale also gets a red REFUNDED stamp at the top of the receipt, the saved picture and the PDF. A partial refund only shows the refund line.
- PDF: guards against a blank extra page when printing from Safari / iPad (single-page PDFs can no longer run past the page; nothing else is printed after the receipt).

## 1.28.0 (2026-11-17)
- Sales page: the WhatsApp button now opens the WhatsApp app directly (whatsapp://send) instead of the web page (wa.me). Same message template; the text is URL-encoded; the number is turned into digits only with a leading 0 replaced by the country code (94 by default).
- Sales page: the number box opens the number keypad, shows the country code (for example +1) as a fixed prefix, only accepts digits, and allows 10 digits with a leading 0 or 9 without. The WhatsApp button stays off until the number is complete.
- Sales page on iPad (landscape): the Items / Branch / Payment column titles no longer overlap. Branch and Payment are hidden at that width; the Branch filter at the top still works.

## 1.27.4 (2026-11-17)
- PDF: on long sales every page now fills top to bottom. The rows on each page are spaced out automatically (more space when there are fewer rows, less when there are more), instead of leaving a big empty gap at the bottom of page 1.

## 1.27.3 (2026-11-16)
- PDF: long sales are now split evenly over pages instead of being cut wherever the page ends. Till slip: up to 22 items on one page; 44 items = 22 + 22; 66 = 22 + 22 + 22. Clean and Brand header split the same way with their own limits.
- The total, return policy, custom text and tagline always stay together at the end, never split across pages.
- Text keeps a readable size (no more tiny print for long sales). Pages after the first get a proper top and bottom margin.

## 1.27.2 (2026-11-16)
- "Save to photos": the saved picture now has a roomy margin (12% of the width) around the receipt, so text is not close to the edge of the phone screen.

## 1.27.1 (2026-11-16)
- Till slip PDF: shrinks automatically for longer sales, so about 34 items with the return policy still fit on one page (was spilling a few lines onto page 2 from about 13).
- Admin: dropdowns redrawn (even padding, chevron 14px from the edge, same height as the other fields).
- Admin: Settings page title no longer sits on top of the first column; both columns start on the same line.

## 1.27.0 (2026-11-16)
- New "Test sale" tab in Admin: your real Square items (with search), a cart with quantities, discount / tax % / tip, and "Checkout & open receipt". It makes a test receipt only, nothing is charged. A custom item can be added if Square has none. Needs test mode on.
- New admin call for the Square item list (cached 10 minutes).

## 1.26.7 (2026-11-16)
- Brand header PDF: with many items the list now sits under the card, so nothing is cut at the page break. Rows never split across pages.

## 1.26.6 (2026-11-16)
- Fixed: "Save to photos" joined the words of the heading ("Yourreceipt"). Words are now spaced explicitly in the saved picture.

## 1.26.5 (2026-11-16)
- "Save to photos" now includes the return policy and custom text (when switched on) at the bottom of the saved picture.

## 1.26.4 (2026-11-16)
- Fixed: the Till slip PDF still ran to a second page with a long return policy. It is now more compact and stays on one page (tested with A4 and Letter).
- Fixed: "Save to photos" could squash the heading ("Yourreceipt"). It now waits for the fonts to load before taking the picture.

## 1.26.3 (2026-11-16)
- Fixed: the Till slip PDF spilled onto a second page. It now stays on one page.
- Fixed: the PDF tab in the admin preview showed unstyled text. It now shows the real layout.

## 1.26.2 (2026-11-16)
- Test receipts (and the demo receipt) with no branch now also show the return policy, custom text and socials from your first Square branch.

## 1.26.1 (2026-11-16)
- The admin preview now matches the real receipt exactly, including return policy, custom text and social links pulled from Square (it uses the same code as the live receipt).
- New "PDF" tab in the preview shows the PDF page, with the policy and custom text.

## 1.26.0 (2026-11-16)
- PDF redesigned. Admin > Design > "PDF layout" now has three layouts: Clean (dark total band), Till slip (fills the whole page) and Brand colour header. The PDF uses the shop logo, name, address, phone, website, return policy and custom text from Square when switched on.
- Sales page has a Light / Dark / Auto button (bottom of the sidebar, top right on phones). It remembers your choice on that device.

## 1.25.1 (2026-11-16)
- Fixed: the Sales page showed a leftover old sidebar with giant icons below the table. Removed.

## 1.25.0 (2026-11-16)
- Sales page redone to match Square's item list closely (measured from your recording): grey sidebar with the shop name and menu, white page, round search box, outlined filter chips that show "Date  Last 7 days", a compact table with a bold header line, one line per sale, pale-green Sent / grey Not sent pills, total on the right, then the WhatsApp number box and button. On phones: no sidebar, a two-line row per sale. The private link hides the Admin link.
- Admin follows the same colours: grey sidebar (shop box on top, medium-weight menu, grey selected row), white pages, light-grey borders, softer outlined fields, Square's pale green and black buttons.

## 1.24.0 (2026-11-15)
- **Sales page rebuilt like Square's item list**: white page, title, search box and filter chips (date, branch, WhatsApp sent / not sent), a count, and one row per sale (time, total, items, branch and register, payment, WhatsApp number and button, a green "Sent" tag). On phones each sale becomes a compact two-line row.
- **Admin made quieter** (less clutter): smaller type, lighter weights, one level of boxes, no boxes inside boxes, thin lines, a page title on every tab, compact left sidebar. The duplicate "Sales" link at the bottom of the sidebar is gone (Sales is in the menu).

## 1.23.0 (2026-11-15)
- **Real SQ Market font** for the admin, the Sales page and the customer receipt's "Square (SQ Market)" font choice (Regular, Medium, Bold). The font files come from Square's open source portal (github.com/square/square.github.io, Apache License 2.0); they are served by the Worker itself (`/fonts/...`), so nothing is loaded from Google. Licence notice: `THIRD-PARTY.md` and `LICENSE-square-fonts.txt`.
- The Square look preset now uses SQ Market too.

## 1.22.1 (2026-11-15)
- **Admin now follows the Square Dashboard look**: left sidebar on tablets and computers (bottom bar on phones, as before), light-grey page with white cards, black pill buttons, Inter font. The Sales page matches. It is all in one block of style rules at the end of the admin's style section, so it can be removed to go back to the old look. Nothing else changes.

## 1.22.0 (2026-11-15)
- **Square look**: new one-click preset in Design (white page, black text and buttons, flat grey cards, Inter font) and a new font choice "Square-style (Inter)". Existing receipts do not change until you press it. Square's own font (SQ Market) is proprietary, so Inter, the closest open font, is used.
- The **Sales page** now uses the same look (flat grey cards, black text, Inter, underlined links), light and dark.

## 1.21.3 (2026-11-15)
- The Square return policy and custom text now show **directly under the receipt card** instead of at the very bottom of the page.
- Withdrew the 1.21.2 "Check what Square sends" button; this release is 1.21.1 plus the placement change only.

## 1.21.1 (2026-11-15)
- Fix: the return policy and custom receipt text did not appear. Square only returns them from API version 2026-08-19, so the branch lookup now asks for that version (falling back to the old one if Square refuses). The saved copy of branch details from older versions is also refreshed on its own instead of waiting up to an hour.

## 1.21.0 (2026-11-15)
- Design -> **Show from Square on every receipt**: three switches (all off by default). They take the **return policy**, the **custom receipt text** and the **social links** (Instagram, Facebook, X) live from each branch's Square location, so every branch shows its own. Policy and text appear at the bottom of the receipt. If Square has nothing for a branch, nothing extra is shown and your own social links stay.
- Update-safe: this release changes only code files. `config.json` and `wrangler.jsonc` are not part of the update zip, so existing setups keep their settings.

## 1.20.1 (2026-11-13)
- The default Sales home-screen icon is now a plain receipt (no shop-specific picture), so the project can be given to anyone. A PNG/JPEG logo set in the admin still takes priority.

## 1.20.0 (2026-11-13)
- The Sales page can be opened without a password from a **private link** (Settings -> Sales link). Bookmark it, or on iPad/iPhone use Share -> Add to Home Screen; it opens full screen like an app. Anyone with the link can see sales, names and phones, so keep it to staff devices. The link comes from your ADMIN_TOKEN: changing ADMIN_TOKEN makes a new link and the old one stops working.
- Home-screen icon: your logo if it is a PNG or JPEG, otherwise a plain receipt picture.

## 1.19.0 (2026-11-13)
- When a customer signs up from their receipt, that sale is now put under them: their name and phone show on the Sales page (ready for WhatsApp), and, if **Collect real stamps** is on and the signup is added to Square, they get the first stamp for that bill. Once per sale.

## 1.18.0 (2026-11-13)
- New staff page **/sales** (also a "Sales" button in the admin header). Same sign-in as the admin. Lists every sale, newest first, with search, branch and date filters.
- Each sale has a **WhatsApp** button: it opens WhatsApp with a ready message and the receipt link; you press Send. Type the number, or it is filled in when a Square customer was attached to the sale. Numbers starting with 0 get the country code (default 94). Sent sales show "sent".
- Settings -> **WhatsApp message**: change the message ({name}, {shop}, {total}, {link}) and the country code.
- The customer's name and phone (from Square) are kept for this page only and are never shown on the receipt.

## 1.17.0 (2026-11-12)
- Own loyalty program, for shops without Square Loyalty. Switch on **Collect real stamps** (Design -> Email signup & loyalty). Every paid order that has a Square customer attached earns one stamp, automatically, even if the customer never taps. A split bill counts once. Optional smallest sale that earns a stamp.
- The receipt shows the customer's real stamps (or "Give your phone number at the till" when no customer was attached). The receipt never shows name or phone.
- Customers tab -> **Loyalty**: members with stamps, +1 / -1, **Redeem** (takes the stamps, counts the reward), Remove, and "Add a customer by hand" (finds them in Square by phone or email).
- New wording labels for the loyalty card (Design -> Wording).
- Refunds do not take stamps back; use -1 if needed.

## 1.16.1 (2026-11-11)
- Split payments: when one order is paid in several parts (several people, or one person with two methods such as card + cash), each receipt now shows "Split payment · Share 1 of 3" with every part's method and amount, and marks which part is this receipt. Other people's card digits are never shown. The wording is editable under Design -> Wording. Everything else on the receipt is unchanged.

## 1.16.0 (2026-11-11)
- Receipt signup now asks for name, email and an optional phone number (each can be switched off under Design -> Email signup). Wording is editable.
- New switch **Add signups to Square customers** (off by default). People already in Square (same email or phone) are skipped and never changed. Each signup shows Added / Already in Square / Not sent / Failed, with Try again.
- Only a real receipt can add one customer, so strangers cannot fill your Square list.
- Customers tab and CSV export show name, phone and Square status.
- Connect button now also asks Square for customer permissions (accounts connected before this must be reconnected). A Production token already has them.
- With only one Square account the Connect button and its setup steps fold away under "Need more than one Square account?".

## 1.15.0 (2026-11-09)
- Several Square accounts in one admin and on one web address. **Connect a Square account** (Locations tab) sends you to Square to approve; repeat for each account. Connections renew themselves.
- Each account has its own card: business details from Square, last notification, sales, its branches, and rules (own name, counter-sales-only override, pause receipts).
- One webhook and one signature key cover every connected account. The old `SQUARE_ACCESS_TOKEN` secret keeps working and shows up as one more account.
- Needs two new secrets for the button: `SQUARE_APP_ID` and `SQUARE_APP_SECRET` (see README).
- Home warns when an account needs reconnecting. Setup checks list each account.

## 1.14.0 (2026-11-04)
- Home on desktop: Results and Recent sales sit side by side (phone layout unchanged).
- Shorter hint text across the admin.
- Locations: each branch keeps name, link and tagline up front; address, links, promo, social and sections are folded away under "More details".
- README: new "Environment variables" section and a guide for putting Cloudflare Access in front of `/admin`.

## 1.13.0 (2026-11-03)
- Home starts with one card that says "All good" or lists what needs fixing, each with a button (rejected Square notifications, no recent sale, stored sales with no register, registers not named yet).
- Results chart shows every day with labels, taps next to receipts opened. Recent sales show whether each receipt was opened, saved or reviewed.
- Registers are cards with a QR thumbnail, copy-link and a shortcut to print.
- Design: the save bar sits under the form, and the live preview can switch between Phone and Desktop width.
- Customers: search box for signups and feedback.

## 1.12.1 (2026-11-03)
- Admin laid out for desktop: wider page with two-column cards (Home, Locations, NFC & QR, Customers, Settings); phone layout unchanged.

## 1.12.0 (2026-11-03)
- Admin panel and sign-in page restyled with the Ledger design system: calm blue accent, hairline cards, system font, automatic dark mode (plus an Appearance setting), floating bottom navigation with icons on phones, icon status marks instead of text glyphs. The customer receipt keeps your shop's own brand colours.

## 1.11.0 (2026-11-03)
- Admin redesigned to be calmer and more professional: Home, Design, Locations, NFC & QR, Customers, Settings. Long forms are grouped into collapsible sections, and the live preview sits beside Design.
- First-time setup guide: connect Square (with a live check), your business, reviews, registers, try it with test mode (QR to scan with your phone), then go live. It opens automatically on a fresh install and can be reopened from Settings.
- Home shows what matters: mode, last sale, results and recent sales. Connection checks live under "Connection details".

## 1.10.0 (2026-11-02)
- QR codes redesigned: round dots, rounded corner eyes (or sharp ones for maximum scanner compatibility), logo in the middle, business name underneath, in black, brand colour or a gradient. Classic squares still available. Style is saved in the admin.
- "Save to photos" and "Download PDF" now include your logo and address at the top and leave out the official Square link (the link stays on the page itself).

## 1.9.0 (2026-11-02)
- Registers show which Square branch they were used at (also in Recent sales and the QR list), and suggested tag names include the branch when you have several.
- QR codes carry the business logo in the middle (Brand logo, else Square's logo, else a monogram badge) and can be downloaded as SVG to resize freely. Codes with a logo use the strongest error correction so they still scan.

## 1.8.0 (2026-11-02)
- Tap queue: each sale can be claimed by one tap, oldest first, so two customers at the same register never get each other's receipt.
  If more than one sale is waiting, the customer confirms the total ("Is this your total?", amount only) before the receipt opens.
  Tapping again straight away reopens the same receipt. A short wait page covers payments that reach us a few seconds after the tap.
- Printable QR codes per location/register on the Dashboard, for phones without NFC.
- Dashboard banner when no sale has arrived for N hours (or Square notifications are being rejected), with an optional phone alert link (e.g. ntfy.sh).
- Results on the Dashboard: taps, receipts opened, saves/PDF, Google review clicks and signups, per register (no personal data).
- Page sections can be switched on/off and reordered per location.
- Wording & language: every customer-facing text can be changed or translated, per location too; date language setting.
- Automatic deletion of receipts and private feedback after a retention period (default 90 days). Signups are kept until you delete them.
- Download and restore all settings from the admin.

## 1.7.0 (2026-11-01)
- Version tracking: shown in the admin header, at `/version`, and in a `generator` meta tag on receipt pages.
- Currency: proper symbols ($, £, €, ¥) instead of codes like "USD", and correct amounts for zero-decimal
  currencies such as JPY (previously 100x too small).
- Review block: tidier spacing; private feedback button is full width.

## 1.6.0
- "Match my Square brand": fills details from Square and sets accent/background/text colours from the Square logo.
- Web orders: stricter detection (Square Online, e-commerce, invoices), a log of what Square sent for ignored orders,
  and a button to remove older stored web orders.

## 1.5.0
- Registers card: every register that has taken a sale, one-click "Name it", per-register tap link.
- Counter sales only: web orders never reach the tap link and are not stored.

## 1.4.0
- Settings: on/off switches for every section and receipt line, look-and-feel options, live preview.

## 1.3.0
- Test mode (self-expiring after 48 h), setup check, richer Square data (items, tax, tip, payment method, refunds, loyalty).

## 1.2.0
- Locations, import from Square, per-location branding, receipt times in the location's timezone.

## 1.1.0
- Admin panel with sign-in lockout, signups/feedback export.

## 1.0.0
- Square webhook -> Durable Object -> branded receipt page opened by an NFC tap.
