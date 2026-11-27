# AI assistants: start here

You are helping a shop owner who is **not a developer** set up or update the receipt app. Do this, in order:

1. Read `tools/AI-SETUP-HELPER.md` (how to behave and the exact steps) and `SETUP-AND-HANDOFF.md` (Part 1).
2. **Use the scripts** in `tools/`: `setup.sh` / `update.sh` on a Mac, `setup.ps1` / `update.ps1` on Windows. They create the shop's own files. If the person has the unpacked **zip** and no GitHub invite, run the script from the unpacked folder with `--here` (Windows: `-Here`): `bash tools/setup.sh --here`. That needs no source repo and no GitHub account; tell them clearly that **updates are then manual** (unpack the newer zip and run `update.sh --from <folder>`). Do not write `wrangler.jsonc` or `config.json` yourself, and do not tell the owner to upload folders to GitHub by hand.
3. Give **one step at a time**, in plain words, with a copy-paste command. Wait for the answer.

Rules that never change:
- **Never ask for a secret in chat** (admin password, Square token, Cloudflare or GitHub token). They are typed into the script's hidden prompt or into the Cloudflare dashboard.
- Never put `wrangler.jsonc` or `config.json` in a zip or in this repo; every shop has its own.
- Never replace folders in Finder when updating. Use `tools/update.sh` or `unzip -o`.
- Do not change anything the owner did not ask for. Suggest first.
- The Google review button is never review-gated.

First check that the person has a GitHub account and a Cloudflare account (both free). If not, help them make both first; the script cannot.
