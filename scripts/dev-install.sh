#!/usr/bin/env bash
# Development: copies the current build into Decky and restarts the loader (briefly reloads the Steam UI).
#   sudo ./scripts/dev-install.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
[ "$(id -u)" = 0 ] || { echo "root required: sudo $0" >&2; exit 1; }
[ -f "$ROOT/dist/index.js" ] || { echo "run scripts/build.sh first" >&2; exit 1; }
HOMEDIR="${DECKY_HOME:-/home/deck/homebrew}"
DEST="$HOMEDIR/plugins/steamos-update-lock"
echo "==> installing to $DEST"
rm -rf "$DEST"; mkdir -p "$DEST/dist"
cp "$ROOT"/{plugin.json,package.json,main.py,LICENSE,README.md} "$DEST/"
cp "$ROOT/dist/index.js" "$DEST/dist/"
cp -r "$ROOT/lock" "$ROOT/py_modules" "$DEST/"
find "$DEST" -name __pycache__ -prune -exec rm -rf {} +
chmod -R a+rX "$DEST"; chmod 755 "$DEST/lock/update-lock"
echo "==> restarting Decky Loader"
systemctl restart plugin_loader
echo "done"
