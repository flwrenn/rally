#!/bin/bash
set -euo pipefail
umask 077
ulimit -c 0

[[ $# == 1 && -f $1 && -s $1 ]] || { echo "Usage: bash scripts/restore-drill.sh ARCHIVE" >&2; exit 2; }

# A service or host address can override the socket even with -h.
# With no locale set, PostgreSQL 18 on macOS refuses to start a cluster.
postgres_tool() {
	env -i PATH="$PATH" LC_ALL=C "$@" >/dev/null 2>&1
}

work=$(mktemp -d /tmp/rally-drill.XXXXXXXX)
cluster=$work/data
cleanup() {
	if [[ -e $cluster/postmaster.pid ]]; then
		postgres_tool pg_ctl -D "$cluster" -m fast -w stop || return 1
	fi
	rm -rf "$work"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

# Verify the same ciphertext before any of the dump reaches PostgreSQL.
if ! cp "$1" "$work/archive.gpg" ||
	! gpg --no-options --batch --no-tty --decrypt <"$work/archive.gpg" >/dev/null 2>&1; then
	echo "Restore drill failed. The archive could not be decrypted." >&2
	exit 1
fi

if ! postgres_tool initdb -D "$cluster" -U drill --encoding=UTF8 --auth-local=trust --auth-host=reject ||
	! postgres_tool pg_ctl -D "$cluster" -o "-h '' -k $work" -l /dev/null -w start; then
	echo "Restore drill failed. PostgreSQL could not start a fresh cluster." >&2
	exit 1
fi
connection=(--no-password --host="$work" --username=drill --dbname=postgres)
if ! gpg --no-options --batch --no-tty --decrypt <"$work/archive.gpg" 2>/dev/null |
	postgres_tool pg_restore "${connection[@]}" --single-transaction --no-owner --no-privileges; then
	echo "Restore drill failed. The archive could not restore the record." >&2
	exit 1
fi
db=$(cd "$(dirname "$0")/../packages/db" && pwd)
migrations=("$db"/migrations/*/)
names=("${migrations[@]%/}")
expected=$(IFS=,; echo "${names[*]##*/}")
if ! counts=$(env -i PATH="$PATH" psql -XAt -v ON_ERROR_STOP=1 "${connection[@]}" \
	-v expected="$expected" -f "$db/restore-check.sql" 2>/dev/null) ||
	[[ ! $counts =~ ^([0-9]+)\|([0-9]+)\|([0-9]+)\|([0-9]+)\|([0-9]+)$ ]]; then
	echo "Restore drill failed. The tables or migrations do not match this checkout." >&2
	exit 1
fi
echo "Planned sessions: ${BASH_REMATCH[1]}. Logged sessions: ${BASH_REMATCH[2]}."
echo "Health samples: ${BASH_REMATCH[3]}. Health reads: ${BASH_REMATCH[4]}."
echo "Daily totals: ${BASH_REMATCH[5]}."
echo "The record restored in a fresh PostgreSQL cluster."
