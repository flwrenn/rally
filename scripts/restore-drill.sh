#!/bin/bash
set -euo pipefail
umask 077
ulimit -c 0

[[ $# == 1 && -f $1 && -s $1 ]] || { echo "Usage: bash scripts/restore-drill.sh ARCHIVE" >&2; exit 2; }

# A service or host address can override the socket even with -h.
postgres_tool() {
	env -i PATH="$PATH" "$@" >/dev/null 2>&1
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

if ! postgres_tool initdb -D "$cluster" -U drill --encoding=UTF8 --auth-local=trust --auth-host=reject ||
	! postgres_tool pg_ctl -D "$cluster" -o "-h '' -k $work" -l /dev/null -w start; then
	echo "Restore drill failed. PostgreSQL could not start a fresh cluster." >&2
	exit 1
fi
connection=(--no-password --host="$work" --username=drill --dbname=postgres)
if ! gpg --no-options --batch --no-tty --decrypt <"$1" 2>/dev/null |
	postgres_tool pg_restore "${connection[@]}" --single-transaction --no-owner --no-privileges ||
	! postgres_tool pg_dump "${connection[@]}" --schema-only --strict-names \
		-t public.planned_sessions -t public.logged_sessions -t public.health_samples -t public.health_reads; then
	echo "Restore drill failed. The archive could not restore the record." >&2
	exit 1
fi
echo "The record restored in a fresh PostgreSQL cluster."
