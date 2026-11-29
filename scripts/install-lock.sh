#!/usr/bin/env bash
# Installa SOLO il lucchetto di sistema, senza Decky. Stato iniziale: 🔒 bloccato.
#   sudo ./scripts/install-lock.sh
# Poi:  update-lock status  |  sudo update-lock unlock  |  sudo update-lock lock
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
[ "$(id -u)" = 0 ] || { echo "serve root: sudo $0" >&2; exit 1; }
bash "$ROOT/lock/update-lock" install
/etc/steamos-update-lock/update-lock status
