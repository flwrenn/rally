#!/bin/sh
# Prepares a fresh clone: turns on the repository's git hooks.
set -eu

cd "$(dirname "$0")/.."
git config core.hooksPath .githooks
echo "Hooks on: .githooks (commit-msg)."
