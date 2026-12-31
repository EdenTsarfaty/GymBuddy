#!/usr/bin/env bash
# Makes `gymbuddy` available from any folder. Run once on the Pi:
#   ./scripts/install-cli.sh
# It only links to the file in this checkout, so later updates apply by themselves.
set -euo pipefail

target="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/backend/bin/gymbuddy.js"
link="/usr/local/bin/gymbuddy"

if [ -e "$link" ] && [ ! -L "$link" ]; then
  echo "$link already exists and isn't a link, so it was left alone." >&2
  exit 1
fi
chmod +x "$target"
sudo ln -sfn "$target" "$link"
echo "Installed. Try: gymbuddy help"
