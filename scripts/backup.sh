#!/bin/bash
set -euo pipefail
umask 077
ulimit -c 0

fail() {
	echo "Backup failed. $1" >&2
	exit 1
}

[[ $# == 0 && ${PGSERVICEFILE:-} == /* && -s $PGSERVICEFILE &&
	${RALLY_BACKUP_RECIPIENT:-} == /* && -s $RALLY_BACKUP_RECIPIENT ]] ||
	fail "The service file or recipient is missing or invalid."

# Tailscale IPv4 addresses are in 100.64.0.0/10. SSH verifies the host key.
[[ ${RALLY_BACKUP_HOST:-} =~ ^100\.([1-9][0-9]{1,2})\.(0|[1-9][0-9]{0,2})\.(0|[1-9][0-9]{0,2})$ &&
	${BASH_REMATCH[1]} -ge 64 && ${BASH_REMATCH[1]} -le 127 &&
	${BASH_REMATCH[2]} -le 255 && ${BASH_REMATCH[3]} -le 255 ]] ||
	fail "RALLY_BACKUP_HOST must be the second machine's Tailscale IPv4 address."

timestamp=$(date -u +%Y%m%dT%H%M%SZ)
name="rally-$timestamp.dump.gpg"
stage=$(mktemp -d /tmp/rally-backup.XXXXXXXX)
trap 'rm -f "$stage/archive" && rmdir "$stage"' EXIT
trap 'exit 1' HUP INT TERM

# Either program can disclose connection details or row values on stderr.
if ! env -i PATH="$PATH" PGSERVICEFILE="$PGSERVICEFILE" PGSYSCONFDIR="$stage" PGSERVICE=rally \
	pg_dump --no-password --format=custom 2>/dev/null |
	gpg --no-options --batch --no-tty --recipient-file "$RALLY_BACKUP_RECIPIENT" \
		--encrypt >"$stage/archive" 2>/dev/null; then
	fail "The dump or encryption failed."
fi
[[ -s $stage/archive ]] || fail "Encryption produced no archive."
partial=.${stage##*/}
# A failed put leaves only a private staging directory. A hard link cannot
# replace an existing archive, even if two jobs publish in the same second.
if ! sftp -b - -oBatchMode=yes -oStrictHostKeyChecking=yes -oConnectTimeout=30 \
	-oServerAliveInterval=30 -oServerAliveCountMax=3 "$RALLY_BACKUP_HOST" >/dev/null 2>&1 <<EOF
cd rally
mkdir $partial
put -f $stage/archive $partial/archive
ln $partial/archive $name
rm $partial/archive
rmdir $partial
EOF
then
	fail "The SSH transfer did not finish. Check the destination for $name."
fi
echo "Saved $name"
