#!/bin/bash
# Double-click this file (from the NEWLY unpacked folder) to update an existing shop.
# If macOS says it cannot be opened: right-click the file, choose Open, then press Open again (only the first time).
cd "$(dirname "$0")" || exit 1
NEW="$PWD"; DEF="$HOME/receipt"
echo "Which shop do you want to update?"
echo "Drag the shop's folder into this window and press Enter. (Just press Enter to use $DEF)"
read -r P
P="${P:-$DEF}"
P="${P/#\~/$HOME}"
P=$(printf '%s' "$P" | sed -e 's/\\ / /g' -e "s/^'//" -e "s/'\$//" -e 's/^"//' -e 's/"$//' -e 's/[[:space:]]*$//')
if [ ! -f "$P/tools/update.sh" ]; then echo; echo "That folder is not a shop (it has no tools/update.sh). Nothing was changed."; read -r -p "Press Enter to close. " _; exit 1; fi
bash "$P/tools/update.sh" --from "$NEW"
echo
read -r -p "Finished. Press Enter to close this window. " _
