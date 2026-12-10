#!/bin/bash
# Double-click this file to set up a new shop.
# If macOS says it cannot be opened: right-click the file, choose Open, then press Open again (only the first time).
cd "$(dirname "$0")" || exit 1
bash tools/setup.sh --here
echo
read -r -p "Finished. Press Enter to close this window. " _
