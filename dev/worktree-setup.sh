#!/usr/bin/env bash
# New-worktree setup: reflink node_modules from the main checkout when the
# lockfiles match, otherwise install from scratch. Run from anywhere inside the
# worktree. Safe to re-run.
set -euo pipefail

WT="$(git rev-parse --show-toplevel)"
MAIN="$(dirname "$(cd "$WT" && cd "$(git rev-parse --git-common-dir)" && pwd)")"
cd "$WT"

if [ "$WT" = "$MAIN" ]; then
    echo "already in the main checkout; nothing to copy"
elif [ -e node_modules ]; then
    echo "node_modules: already present"
elif ! cmp -s package-lock.json "$MAIN/package-lock.json"; then
    echo "node_modules: lockfile differs from main, installing"
    npm ci
elif cp -a --reflink=always "$MAIN/node_modules" node_modules 2>/dev/null; then
    echo "node_modules: copied (reflink)"
else
    rm -rf node_modules
    echo "node_modules: no reflink support, installing"
    npm ci
fi
