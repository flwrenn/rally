#!/bin/bash
# OpenSSH's local server mode exercises the transfer without a network or SSH keys.
set -euo pipefail
umask 077
# With no locale set, PostgreSQL 18 on macOS refuses to create a cluster.
export LC_ALL=C
cd "$(dirname "$0")/.."
work=$(mktemp -d /tmp/rally-test.XXXXXXXX)
export GNUPGHOME=$work/keys RALLY_BACKUP_HOST=100.64.0.1
export RALLY_BACKUP_RECIPIENT=$work/public.gpg PGSERVICEFILE=$work/service
export work
for server in /usr/libexec/sftp-server /usr/lib/openssh/sftp-server /usr/libexec/openssh/sftp-server; do
	if [[ -x $server ]]; then break; fi
done
export server
cleanup() {
	if [[ -e $work/source/postmaster.pid ]]; then
		pg_ctl -D "$work/source" -m fast -w stop >/dev/null || return 1
	fi
	gpgconf --kill all
	rm -rf "$work"
}
trap cleanup EXIT
mkdir "$GNUPGHOME"
printf '\n' | gpg --batch --pinentry-mode loopback --passphrase-fd 0 \
	--quick-generate-key drill@example.test default default 1d
gpg --export drill@example.test >"$RALLY_BACKUP_RECIPIENT"
initdb -D "$work/source" -U drill --auth-local=trust --auth-host=reject >/dev/null
pg_ctl -D "$work/source" -o "-h '' -k $work" -l /dev/null -w start >/dev/null
export DATABASE_URL="postgres://drill@localhost/postgres?host=$work"
node scripts/db-migrate.ts
node --input-type=module <<'JS'
import { connectDatabase, newPlannedSessionId, savePlannedSession } from './packages/db/src/index.ts';
import { toPlannedSession } from './packages/engine/src/index.ts';
const session = toPlannedSession({
  userId: 'drill', id: newPlannedSessionId(), date: '2026-03-05', sport: 'gym',
  sessionType: 'invented session', tier: 'key', minutes: 25, confirmation: { kind: 'entered' },
});
if (!session.ok) throw Error('Invalid fixture');
const { db, close } = connectDatabase(process.env.DATABASE_URL);
await savePlannedSession(db, session.value);
await close();
JS
printf '[rally]\nhost=%s\nuser=drill\ndbname=postgres\n' "$work" >"$PGSERVICEFILE"

backup() {
	/bin/bash -c '
		sftp() { command sftp -D "$server -d $work ${deny:-}" "$@"; }
		date() { echo 20261212T010000Z; }
		source scripts/backup.sh
	'
}
reject() {
	if "$@" >"$work/output" 2>&1; then
		echo "Unexpected success: $1" >&2
		exit 1
	fi
	if grep -q invented-secret "$work/output"; then exit 1; fi
}
reject backup
mkdir "$work/rally"
RALLY_BACKUP_HOST=100.128.0.1 reject backup
RALLY_BACKUP_HOST=100.64.0.256 reject backup
RALLY_BACKUP_HOST=127.0.0.1 reject backup
RALLY_BACKUP_RECIPIENT='' reject backup
echo invented-secret >"$work/invalid"
RALLY_BACKUP_RECIPIENT=$work/invalid reject backup
PGSERVICEFILE=$work/invalid reject backup
[[ -z $(ls -A "$work/rally") ]]
deny="-P write" reject backup
[[ -z $(ls "$work/rally") ]]
compgen -G "$work/rally/.rally-backup.*" >/dev/null

backup
archive=$work/rally/rally-20261212T010000Z.dump.gpg
[[ -s $archive ]]
gpg --batch --decrypt <"$archive" 2>/dev/null |
	pg_restore --data-only -f - | grep 'invented session' >/dev/null
cp "$archive" "$work/original"
reject backup
cmp "$archive" "$work/original"
[[ $(ls "$work/rally") == rally-20261212T010000Z.dump.gpg ]]
reject bash scripts/restore-drill.sh "$archive" postgres://example.test/other
head -c 100 "$archive" >"$work/truncated"
reject bash scripts/restore-drill.sh "$work/truncated"
PGSERVICE=rally PGHOSTADDR=127.0.0.1 PGPORT=1 bash scripts/restore-drill.sh "$archive" >"$work/drill"
grep -F 'Planned sessions: 1. Logged sessions: 0.' "$work/drill"
grep -F 'Daily totals: 0.' "$work/drill"
echo "Backup checks passed."
