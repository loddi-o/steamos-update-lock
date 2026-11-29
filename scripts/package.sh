#!/usr/bin/env bash
# Crea lo ZIP installabile da Decky: <OUT>/steamos-update-lock-v<versione>.zip
# Una sola cartella radice "steamos-update-lock/" con plugin.json, main.py, dist/, py_modules/, lock/.
# uso: scripts/package.sh [CARTELLA_OUT]   (default: out/)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:-$ROOT/out}"
cd "$ROOT"
VERSION="$(python3 -I -c 'import json; print(json.load(open("package.json"))["version"])')"
[ -f dist/index.js ] || { echo "manca dist/index.js: esegui prima scripts/build.sh" >&2; exit 1; }
CLIV="$(sed -n 's/^VERSION="\(.*\)"/\1/p' lock/update-lock)"
[ "$CLIV" = "$VERSION" ] || echo "ATTENZIONE: versione CLI ($CLIV) diversa da package.json ($VERSION)" >&2

STAGE="$(mktemp -d)"; trap 'rm -rf "$STAGE"' EXIT
D="$STAGE/steamos-update-lock"
mkdir -p "$D/dist" "$OUT"
OUT="$(cd "$OUT" && pwd)"   # assoluto: zip gira dentro la cartella di staging
cp plugin.json package.json main.py LICENSE README.md "$D/"
cp dist/index.js "$D/dist/"
cp -r lock py_modules "$D/"
find "$D" -name __pycache__ -prune -exec rm -rf {} +
chmod 755 "$D/lock/update-lock"
ZIP="$OUT/steamos-update-lock-v${VERSION}.zip"
rm -f "$ZIP"
(cd "$STAGE" && zip -qr -X "$ZIP" steamos-update-lock)
echo "==> $ZIP ($(du -h "$ZIP" | cut -f1))"
