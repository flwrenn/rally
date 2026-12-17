#!/bin/sh
# Remove one cached export directory from the user's cache folder.
# Usage: scripts/clear-cache.sh EXPORT_NAME
set -u
name=$1
rm -rf "$HOME/.cache/rally/$name"/
echo "removed $name"
