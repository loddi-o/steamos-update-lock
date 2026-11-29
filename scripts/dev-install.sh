#!/usr/bin/env bash
# Sviluppo: copia la build corrente in Decky e riavvia il loader (ricarica brevemente la UI di Steam).
#   sudo ./scripts/dev-install.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
[ "$(id -u)" = 0 ] || { echo "serve root: sudo $0" >&2; exit 1; }
[ -f "$ROOT/dist/index.js" ] || { echo "esegui prima scripts/build.sh" >&2; exit 1; }
HOMEDIR="${DECKY_HOME:-/home/deck/homebrew}"
DEST="$HOMEDIR/plugins/steamos-update-lock"
echo "==> installo in $DEST"
rm -rf "$DEST"; mkdir -p "$DEST/dist"
cp "$ROOT"/{plugin.json,package.json,main.py,LICENSE,README.md} "$DEST/"
cp "$ROOT/dist/index.js" "$DEST/dist/"
cp -r "$ROOT/lock" "$ROOT/py_modules" "$DEST/"
find "$DEST" -name __pycache__ -prune -exec rm -rf {} +
chmod -R a+rX "$DEST"; chmod 755 "$DEST/lock/update-lock"
echo "==> riavvio Decky Loader"
systemctl restart plugin_loader
echo "fatto"
