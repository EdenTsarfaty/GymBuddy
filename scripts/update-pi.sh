#!/usr/bin/env bash
# Releases the latest main on the server: stop, back up, pull, install, start.
# Run on the Pi:  ./scripts/update-pi.sh
# If the systemd service has another name:  SERVICE=name ./scripts/update-pi.sh
set -euo pipefail

# Everything is inside main() so bash has read the whole script before
# `git pull` can replace this file.
main() {
  local service="${SERVICE:-gymbuddy}"
  cd "$(dirname "${BASH_SOURCE[0]}")/.."

  if ! systemctl cat "$service" >/dev/null 2>&1; then
    echo "No systemd service called '$service'. Set SERVICE=<name> and run again." >&2
    exit 1
  fi
  if [ "$(git branch --show-current)" != "main" ]; then
    echo "This checkout is not on main. Run 'git switch main' first." >&2
    exit 1
  fi

  echo "==> Fetching"
  git fetch origin main

  echo "==> Stopping $service"
  sudo systemctl stop "$service"
  # Whatever goes wrong from here on, don't leave the backend down.
  trap 'echo "==> Update failed, starting $service again" >&2; sudo systemctl start "$service"' EXIT

  if [ -f backend/data/gymbuddy.db ]; then
    mkdir -p backend/data/backups
    local backup="backend/data/backups/pre-update-$(date +%Y-%m-%dT%H-%M-%S).db"
    cp backend/data/gymbuddy.db "$backup"
    echo "==> Database backed up to $backup"
  fi

  echo "==> Pulling"
  git merge --ff-only origin/main

  echo "==> Installing backend dependencies"
  (cd backend && npm ci)

  echo "==> Starting $service"
  local since
  since="$(date '+%Y-%m-%d %H:%M:%S')"
  trap - EXIT
  sudo systemctl start "$service"
  sleep 5
  # --all: without it, coloured log lines show up as "[81B blob data]".
  sudo journalctl -u "$service" --since "$since" --no-pager --all

  if ! systemctl is-active --quiet "$service"; then
    echo "==> $service is NOT running. See the log above." >&2
    exit 1
  fi
  echo "==> $service is running at $(git log --oneline -1)"
}

main "$@"
