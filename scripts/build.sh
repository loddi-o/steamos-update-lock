#!/usr/bin/env bash
# Full check + build: lock CLI tests, backend tests, parser tests, typecheck, bundle.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
source scripts/env.sh
if ! command -v pnpm >/dev/null; then
  bash scripts/setup-node.sh
  source scripts/env.sh
fi
[ -d node_modules ] || pnpm install --frozen-lockfile

echo "==> lock CLI tests";  bash tests/lock/test_update_lock.sh >/dev/null && echo "   ok"
echo "==> backend compile";     python3 -I -m compileall -q py_modules main.py
echo "==> backend tests";        python3 -m unittest discover -s tests/backend -t tests/backend
echo "==> BBCode parser tests";  node --experimental-strip-types --no-warnings tests/frontend_bbparse.test.mjs >/dev/null && echo "   ok"
echo "==> typecheck";           pnpm run typecheck >/dev/null && echo "   ok"
echo "==> bundle";              pnpm run build >/dev/null
echo "OK: dist/index.js ready"
