#!/usr/bin/env bash
# Installs ONLY the system lock, without Decky. Initial state: 🔒 locked.
#   sudo ./scripts/install-lock.sh
# Then:  update-lock status  |  sudo update-lock unlock  |  sudo update-lock lock
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
[ "$(id -u)" = 0 ] || { echo "root required: sudo $0" >&2; exit 1; }
bash "$ROOT/lock/update-lock" install
/etc/steamos-update-lock/update-lock status
