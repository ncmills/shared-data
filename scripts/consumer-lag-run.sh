#!/bin/bash
# consumer-lag-run.sh — launchd entrypoint for the daily consumer-lag guard.
# Fast-forwards THIS checkout to origin/main with explicit errors (no -q), then runs the guard.
# Fails loud (exit 2, "RED checkout-behind") if the checkout cannot be brought to origin/main.
# Usage: scripts/consumer-lag-run.sh   (cwd-independent; runs against the checkout holding this script)
set -u
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT" || { echo "RED checkout-behind: cannot cd $ROOT"; exit 2; }
git fetch origin main; rc=$?
if [ "$rc" -ne 0 ]; then
  echo "RED checkout-behind: git fetch origin main failed (rc=$rc) in $ROOT"; exit 2
fi
if ! git merge --ff-only origin/main; then
  echo "RED checkout-behind: ff-only merge failed in $ROOT (branch $(git rev-parse --abbrev-ref HEAD), dirty=$(git status --porcelain | wc -l | tr -d ' '))"; exit 2
fi
HEAD_SHA="$(git rev-parse HEAD)"; ORIGIN_SHA="$(git rev-parse origin/main)"
if [ "$HEAD_SHA" != "$ORIGIN_SHA" ]; then
  echo "RED checkout-behind: HEAD ${HEAD_SHA:0:7} != origin/main ${ORIGIN_SHA:0:7} in $ROOT"; exit 2
fi
echo "=== $(date '+%F %T') ${HEAD_SHA:0:7}"
exec npm run -s lag
