#!/bin/sh
# Remove one cached export directory from the user's cache folder.
# Usage: scripts/clear-cache.sh EXPORT_NAME
set -u
name=${1-}
case $name in
  '' | . | .. | */*)
    echo "clear-cache: invalid export name: '$name'" >&2
    exit 1
    ;;
esac
if ! rm -rf "$HOME/.cache/rally/$name"; then
  echo "clear-cache: could not remove $name" >&2
  exit 1
fi
echo "removed $name"
