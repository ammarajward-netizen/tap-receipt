# Tap-for-receipt (Square + Cloudflare Workers)

Customer taps an NFC tag after paying -> sees your branded receipt page.

> **AI assistants: stop and read `AI-START-HERE.md` first.** Use the setup scripts. Do not build `wrangler.jsonc` or `config.json` by hand, and never ask the owner to paste a token into chat.

## Licence
MIT (see `LICENSE`). In plain words: free to use and change, provided "as is", with no warranty, and the authors are not liable for anything that happens from using it. You run it at your own risk. Third-party parts keep their own licences (`THIRD-PARTY.md`). The app only works with Square and Cloudflare.

## Deploy to Cloudflare button (only when the repo is public)
Once this repository is public, this button copies it into your own GitHub account and deploys it to your own Cloudflare account (in the public copy `ammarajward-netizen/tap-receipt` is filled in with that repo's name automatically):

`[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/ammarajward-netizen/tap-receipt)`

It asks for two secrets (named in `.dev.vars.example`): `ADMIN_TOKEN` (the password for your admin page: make a long random one and keep it) and `SQUARE_ACCESS_TOKEN` (your Square Production access token, see below). Then:

1. **Turn the address on.** After the first deploy the Worker's web address (`workers.dev`) is OFF. In Cloudflare open the Worker, **Settings**, **Domains & Routes**, and switch on the **Production** address under "Worker URL". Without this, nothing opens.
2. Open `https://<that address>/admin` and sign in with your `ADMIN_TOKEN`. (A brand-new address can show a security error for a few minutes: wait and try again.)
3. Press **Create the webhook for me**, then **Import everything from Square**.

The Worker is called `receipt` whatever name you type in the form. The one-script setup below does the same with fewer clicks. (The button was tried once on 2026-12-13: it deployed and the admin page worked once the address was switched on.)

## Make your Square app (2 minutes, once per shop)
You need a Square **Production access token**. No separate developer account is needed: use the same email and password as your normal Square Dashboard.
1. Open https://developer.squareup.com/console/en/apps and sign in.
2. On the **Applications** page click the big **+** tile.
3. Type a name (for example `Receipts`) and press **Next**.
4. Two short questions follow ("What will you build first?" and "Find your audience"). They only tailor Square's sample pages and give the app **no permissions**. Press **Skip** on both (or tick anything and press Next, then Complete; it makes no difference).
5. The app opens. In the left menu choose **Credentials**.
6. At the top it starts on **Sandbox**. Switch it to **Production**. A Sandbox token will not work.
7. Next to **Production Access token** press **Show**, then the copy icon.
8. Paste it into the setup script's hidden prompt. Never paste it into chat, email or a document.

There is nothing to tick: this token has full access to your own Square account, and the app needs no permission settings. Treat it like a bank password: anyone who can open that Credentials page can show it. If it leaks, make a new one in the same place. (Permission scopes only exist for the optional "Connect a Square account" button used to add a second Square account.)

## Quick setup (about 15 minutes, one script)

You need a free **GitHub** account, a free **Cloudflare** account, and a Square developer app with a **Production access token**. If this repo is private, the owner must invite your GitHub account first.

Mac (Terminal, after `gh auth login`):
```
gh api "repos/ammarajward-netizen/tap-receipt/contents/tools/setup.sh?ref=stable" -H "Accept: application/vnd.github.raw" > ~/setup.sh
bash ~/setup.sh
```
Windows (PowerShell):
```
gh api "repos/ammarajward-netizen/tap-receipt/contents/tools/setup.ps1?ref=stable" -H "Accept: application/vnd.github.raw" | Set-Content -Encoding UTF8 $HOME\setup.ps1
powershell -ExecutionPolicy Bypass -File $HOME\setup.ps1
```
(`ammarajward-netizen/tap-receipt` is this repo's name on GitHub.) The script asks for the Square token (the shop name comes from Square), creates the shop's own private GitHub repo and Cloudflare Worker, deploys, and asks for the admin password and Square token with hidden input. Then open `<address>/admin` and follow the **Next step** card; press **Create the webhook for me** once the Square token is in. Full guide: `SETUP-AND-HANDOFF.md`. To update a shop later: `tools/update.sh` (Mac) or `tools/update.ps1` (Windows).

**Easiest, with the zip:** unpack it and double-click **Setup (Mac).command** (Mac) or **Setup (Windows).bat** (Windows). The first time, macOS may say it cannot be opened: right-click the file, choose Open, then Open again. To update a shop later, unpack the newer zip and double-click **Update (Mac).command** / **Update (Windows).bat**; it asks which shop (drag its folder into the window, or just press Enter for the default `receipt`).

**Have only the zip (no GitHub invite)?** Unpack it, open Terminal in the unpacked folder and run `bash tools/setup.sh --here` (Windows: `powershell -ExecutionPolicy Bypass -File tools\setup.ps1 -Here`). It uses the files in that folder, needs no source repo, and GitHub is optional (only for a private backup copy). **Updates are then manual:** unpack the newer zip and run `bash <your shop folder>/tools/update.sh --from <unpacked folder>`.

## No scripts?

The zip leaves out `config.json` and `wrangler.jsonc` on purpose (they belong to one shop). Do not build them by hand: run `bash tools/setup.sh --here` (Windows: `tools\setup.ps1 -Here`), which creates them for you.

## Admin panel
Open `<your URL>/admin` and sign in with your `ADMIN_TOKEN`. From there you can:
- **Dashboard:** recent sales per location, counts, and the exact NFC tag URL for each location.
- **Settings:** business name, logo, colours, section order/visibility, Google review link, promo block, social links,
  accounting-app buttons, email-signup wording, loyalty card display, custom HTML. Changes go live as soon as you press Save.
- **Import from Square:** on the Locations tab (or "Fill blanks from my Square business" in Settings) the admin reads your
  locations from Square: name, address, phone, website, logo, timezone and Instagram/X/Facebook. It only fills blank fields,
  and nothing is saved until you press Save. Needs `SQUARE_ACCESS_TOKEN`. Receipt times use each location's timezone.
- **Registers:** the Locations tab lists register/device IDs seen on recent sales so you can give each counter its own tag.
  Settings layer as defaults -> location -> register.
- **Locations (manual):** add each Square location ID (or register device ID) with its own friendly tag name, name/tagline,
  review link, promo and social links. Blank fields inherit the defaults.
- **Signups / Feedback:** view, delete (e.g. on request) and download CSV.
`config.json` in GitHub is only the starting default; once you save in the admin, the admin settings win.
"Reset to defaults" returns to `config.json`.

Security: sign-in is locked for 15 minutes after 5 wrong attempts; the session cookie is HttpOnly/Secure/SameSite=Strict;
all saved links must be http(s)/mailto and colours are validated. Rotating `ADMIN_TOKEN` signs everyone out.
Anyone with the token can change your receipt pages, so make it long and random (e.g. 32+ characters).

## Notes
- Storage is a Cloudflare Durable Object (SQLite-backed, on the free plan), so a tap always sees the latest sale.
- **Multiple locations / registers:** write each tag as `<URL>/r/<SQUARE_LOCATION_ID>` (find IDs in Square Dashboard -> Account & Settings -> Business -> Locations, or the Developer Dashboard).
  A register's device ID works too, which helps when one location has several counters.
  Or give them friendly names in `TAGS`, e.g. `{"colombo": "<location id>", "kandy": "<location id>"}`, then use `/r/colombo`.
  `/r/any` shows the latest sale across all locations (single-location shops only).
- Receipts older than 3 minutes are not shown to a tap (`RECEIPT_MAX_AGE_SECONDS`).
- The webhook rejects anything without a valid Square signature.

## Test mode (until your NFC card arrives)
Dashboard -> Test mode -> Turn on. "Create test sale & open" makes a sample receipt; paste the `/r/...` link into your phone's
browser to see exactly what the card will open. Real Square sales work too. It switches itself off after 48 hours; turn it off
before customers use the card. "Check my setup" on the Dashboard shows what is still missing (token, signature key, webhook).

## Environment variables

Put these in the Cloudflare dashboard under your Worker -> Settings -> Variables and Secrets, type **Secret** (not a build variable):

| Name | What it is |
|---|---|
| `ADMIN_TOKEN` | Long random password for `/admin`. |
| `SQUARE_ACCESS_TOKEN` | Optional once you use the Connect button. A Square production token for one account. Can also be pasted in Admin, Locations, Square token (saved encrypted; wins over this secret). |
| `SQUARE_WEBHOOK_SIGNATURE_KEY` | Signature key of your Square webhook subscription. One key covers every connected account. |
| `SQUARE_APP_ID` | Application ID of your Square app (only for the "Connect a Square account" button). |
| `SQUARE_APP_SECRET` | Application secret of the same app. Never share it. |

These are plain variables and live in your own `wrangler.jsonc` (they overwrite the dashboard on every deploy):

| Name | What it is |
|---|---|
| `SQUARE_NOTIFICATION_URL` | Optional since 1.30.0 (the app detects its own address). If set, it must match the Square webhook URL exactly. Leave it out unless you have a reason. |
| `RECEIPT_MAX_AGE_SECONDS` | How long a sale can be tapped, default `"180"`. |
| `TAGS` | Optional friendly names, default `{}`. |
| `SQUARE_API` | Optional, only to use another Square API address. |

Never replace your own `wrangler.jsonc` with one from a zip.

## Several Square accounts (1.15.0+)

Use this when your branches are spread over more than one Square account, all under one web address.

1. Square Developer Dashboard -> your app -> **OAuth**: add the Redirect URL `https://YOUR-ADDRESS/oauth/square/callback` and save. Copy the **Application ID** and **Application secret**.
2. Cloudflare -> your Worker -> Variables and secrets: add the Secrets `SQUARE_APP_ID` and `SQUARE_APP_SECRET`.
3. Square -> Webhooks: one subscription for `payment.updated` at your `/webhook` address. It covers every account that approves your app.
4. Admin -> Locations -> **Connect a Square account**. Sign in to the account you want and approve. Repeat for the next account (Square asks you to sign in each time).
5. Under each account card set its rules, then press **Add its branches below**, name the registers and Save.

How it behaves: each sale is matched to the account that sent it, so receipts, loyalty and branches stay with the right account. Connections renew themselves every 30 days. If one ever fails, Home says which account needs reconnecting. The old `SQUARE_ACCESS_TOKEN` secret still works and appears as one more account. Connected tokens are stored in your Worker's private storage, never shown in the admin. **Disconnect** also revokes the token at Square.

If you change your domain, add the new Redirect URL in Square before connecting again.

## Loyalty program without Square Loyalty (1.17.0+)

1. Admin -> Design -> Email signup & loyalty: set the title, reward and stamps needed, switch on **Collect real stamps**. Make sure the **Loyalty card** page section is on too. Save.
2. At the till, attach the customer to the sale in Square POS (add customer, search by phone). Customers who sign up on the receipt page are added to Square if you use "Add signups to Square customers", so you can find them.
3. When the order is paid, the customer gets one stamp. Nothing is needed from the customer.
4. Customers tab -> Loyalty shows everyone. When someone has enough stamps it says Reward ready: give the reward, then press **Redeem**.
5. If a sale had no customer attached, use "Add a customer by hand" and press +1.

Notes: one stamp per order (a split bill counts once). Refunds do not remove stamps. The stamp count is kept in the app, not in Square.

## Split bills (1.16.1+)

Square records each part of a split bill as its own payment, so each part gets its own receipt and its own tap. When an order has more than one part, the receipt says "Split payment · Share 1 of 3" and lists every part with its method and amount (cash or card, no card digits). One customer paying with two methods works the same way: two parts, two taps.

## Adding signups to Square customers (1.16.0+)

1. Admin -> Design -> Email signup: choose whether to ask for a name and a phone number, then switch on **Add signups to Square customers** and Save.
2. A customer who ticks the consent box is added to the Square account that took the sale. If someone with the same email or phone is already in Square, nothing is created or changed.
3. The Customers tab shows what happened to each signup. If it says Failed, the reason is shown; fix it (usually a missing permission) and press **Try again**.
4. Needed permission: a Production access token has it. Accounts connected with the Connect button before 1.16.0 must be reconnected once.

Deleting a signup in the admin does not delete the person from Square.

## Extra lock on /admin (Cloudflare Access, optional)

This adds an email login in front of the admin, on top of your token. Do it after your own domain is working.

1. Cloudflare dashboard -> Zero Trust -> Access -> Applications -> Add an application -> Self-hosted.
2. Application domain: your receipt domain, path `admin*` (add a second entry for `admin/*`).
3. Add a policy: Action **Allow**, include **Emails** and enter your own email address.
4. Do NOT protect `/r/*`, `/receipt/*`, `/webhook`, `/event`, `/signup`, `/feedback`, `/logo/*` or `/version`. Customers and Square need them open.
5. Save, then open `/admin`: you should be asked for an email code before the normal sign-in.

## Version & updates

The running version is shown next to "Receipt admin" in the admin header and at `https://YOUR-WORKER/version`.
Compare it with `VERSION` in `src/version.js` (and `CHANGELOG.md`) to confirm your latest upload is the one deployed.
After pushing to GitHub, Cloudflare redeploys automatically. If `/version` still shows the old number, the build has not finished or failed (check Deployments in the Cloudflare dashboard).
Your admin settings are stored in Cloudflare and survive updates. `config.json` only supplies first-time defaults.

## How a tap picks the receipt (1.8.0+)

Each sale can be claimed by one tap, oldest first, at the register (or location) that took it. If two sales are waiting, the customer is asked
"Is this your total?" (amount only) before the receipt opens. The same phone tapping again within 30 seconds reopens its receipt. A sale not tapped within 3 minutes expires.
Test mode skips this queue so you can tap as often as you like.

## Housekeeping

Receipts and private feedback are deleted after the retention period (Settings → Data & alerts, default 90 days). Even with "No time limit" only the newest 3,000 receipts are kept (older ones are removed to keep the shop fast). Email signups are never deleted automatically; remove them one by one on the admin page.

## Sales page and WhatsApp
Open `https://YOUR-WORKER/sales` (same sign-in as `/admin`). It lists every sale. Press **WhatsApp** on a sale to open WhatsApp with the receipt link ready; you press Send. Change the message under Settings -> WhatsApp message.

### Sales link for staff devices (no password)
Admin -> Settings -> **Sales link** shows a private address. Open it on the iPad, then Share -> Add to Home Screen. It opens full screen with your logo as the icon. Anyone with the link can see sales, so use it only on staff devices. Changing `ADMIN_TOKEN` makes a new link.
