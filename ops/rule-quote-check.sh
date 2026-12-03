#!/bin/bash
# ops/rule-quote-check.sh — weekly rule-quote fetcher (IDHAW-WRONG-LAW-P0 (4) Part B).
# For each ruleSites repo below, runs guards/rule-quote-check-cli.ts from the shared-data checkout.
# Writes ONLY guards/rule-quote-status.json (or the configured statusFile) in each repo working tree.
# Never commits, pushes, deploys or touches anything else. A repo without guards["rule-quotes"] config
# is reported and skipped (CLI exit 2); the script carries on to the next repo.
set -u
SHARED_DATA="${SHARED_DATA:-$HOME/shared-data}"
REPOS=(
  "$HOME/idonthaveawill"        # idhaw
  "$HOME/imfrustrated.org"      # imfrustrated
  "$HOME/ssdi-platform"         # aissdi
  "$HOME/claude/peptide-stack"  # wpd
  "$HOME/cornerstone-peptide"   # cornerstone
)
cd "$SHARED_DATA" || { echo "$(date -u +%FT%TZ) no shared-data checkout at $SHARED_DATA"; exit 1; }
for repo in "${REPOS[@]}"; do
  echo "$(date -u +%FT%TZ) == $repo"
  if [ ! -d "$repo" ]; then echo "skip: no such dir"; continue; fi
  node --import tsx guards/rule-quote-check-cli.ts "$repo" "$@" || echo "skip: exit $? (see above)"
done
