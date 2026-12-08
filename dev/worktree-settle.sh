#!/usr/bin/env bash
# Settled-thread cleanup: stop this worktree's dev server. T3 runs it in the
# worktree when its thread settles. Safe to re-run.
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"
node dev/serve.mjs stop
