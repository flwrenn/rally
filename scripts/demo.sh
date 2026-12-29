#!/bin/bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."

if ! command -v initdb >/dev/null || ! command -v pg_ctl >/dev/null; then
	echo "The demo needs PostgreSQL's initdb and pg_ctl on PATH." >&2
	exit 1
fi

work=$(mktemp -d /tmp/rally-demo.XXXXXXXX)
cleanup() {
	if [[ -e $work/db/postmaster.pid ]]; then
		pg_ctl -D "$work/db" -m fast -w stop >/dev/null || return 1
	fi
	rm -rf "$work"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
# A second signal, or one that no trap can catch, ends this script before its cleanup is done. This
# job ignores them, has a process group of its own, and removes what is left once the script is gone.
set -m
(
	trap '' HUP INT TERM
	while kill -0 $$; do sleep 0.2; done
	cleanup
) </dev/null >/dev/null 2>&1 &
set +m

export PGPORT=5432 PGSSLMODE=disable
export DATABASE_URL="postgres://demo@localhost/postgres?host=$work"
export RALLY_BRIDGE_TOKEN='' RALLY_BRIDGE_DIR=''
initdb -D "$work/db" -U demo --locale=C --encoding=UTF8 --auth-local=trust --auth-host=reject >/dev/null
if ! pg_ctl -D "$work/db" -o "-h '' -k $work" -l "$work/server.log" -w start >/dev/null; then
	if [[ -s $work/server.log ]]; then cat "$work/server.log" >&2; fi
	exit 1
fi
node scripts/db-migrate.ts
node --input-type=module <<'JS'
import { currentUser } from './apps/web/lib/current-user.ts';
import { weekOf } from './apps/web/lib/week.ts';
import {
  applyHealthSnapshot, connectDatabase, newLoggedSessionId, newPlannedSessionId, saveLoggedSession,
  savePlannedSession,
} from './packages/db/src/index.ts';
import { toHealthSnapshot, toLoggedSession, toPlannedSession } from './packages/engine/src/index.ts';

const user = await currentUser(undefined);
if (user.kind !== 'signed-in') throw Error('The demo needs a local user.');
const { days } = weekOf();
const week = [
  {
    date: days[0], sport: 'trail-running', sessionType: 'Easy run', tier: 'supporting', minutes: 40,
    logged: { minutes: 35, effort: 3, ratings: { breathing: 2, upperBody: 0 } },
  },
  { date: days[2], sport: 'gym', sessionType: 'Strength', tier: 'optional', minutes: 45 },
  { date: days[4], sport: 'bouldering', sessionType: 'Technique', tier: 'key', minutes: 60 },
];
// Invented Yazio entries, one per meal. Thursday has no protein and a fat total of zero.
const meals = [
  { day: days[0], type: 'Dietary Calories', unit: 'kcal', values: ['650.5', '820', '669.5'] },
  { day: days[0], type: 'Carbohydrates', unit: 'g', values: ['80.2', '95.5', '84.3'] },
  { day: days[0], type: 'Protein', unit: 'g', values: ['35', '0', '48.6'] },
  { day: days[0], type: 'Total Fat', unit: 'g', values: ['22.4', '31', '18.1'] },
  { day: days[3], type: 'Dietary Calories', unit: 'kcal', values: ['540', '910'] },
  { day: days[3], type: 'Carbohydrates', unit: 'g', values: ['120.75', '98.4'] },
  { day: days[3], type: 'Total Fat', unit: 'g', values: ['0'] },
];

const { db, close } = connectDatabase(process.env.DATABASE_URL);
try {
  for (const { logged, ...plan } of week) {
    const planned = toPlannedSession({
      ...plan, userId: user.userId, id: newPlannedSessionId(), confirmation: { kind: 'entered' },
    });
    if (!planned.ok) throw Error('Invalid demo plan.');
    await savePlannedSession(db, planned.value);
    if (!logged) continue;
    const completed = toLoggedSession({
      ...plan, ...logged, userId: user.userId, id: newLoggedSessionId(), plannedSessionId: planned.value.id,
    });
    if (!completed.ok) throw Error('Invalid demo log.');
    const result = await saveLoggedSession(db, completed.value);
    if (result.kind !== 'saved') throw Error(result.kind);
  }
  const readAt = new Date().toISOString();
  for (const type of new Set(meals.map((meal) => meal.type))) {
    const samples = meals
      .filter((meal) => meal.type === type)
      .flatMap(({ day, unit, values }) => values.map((value, index) => {
        const start = `${day}T${String(8 + 5 * index).padStart(2, '0')}:00:00+01:00`;
        return { start, end: start, source: 'Yazio', value, unit, duration: '0', name: `${value} ${unit}` };
      }));
    const snapshot = toHealthSnapshot({
      type, readAt, receivedAt: readAt, file: 'demo', limit: samples.length + 1, samples,
    });
    if (!snapshot.ok) throw Error('Invalid demo nutrition.');
    if (await applyHealthSnapshot(db, user.userId, snapshot.value) !== 'applied') {
      throw Error('Demo nutrition was not stored.');
    }
  }
} finally {
  await close();
}
JS

# `pnpm test:browser` runs on the same throwaway database, in place of the app on port 3100.
if (($#)); then
	"$@"
	exit
fi

echo "Demo week at http://127.0.0.1:3100. Ctrl-C discards the demo database."
pnpm --filter @rally/web dev --hostname 127.0.0.1 --port 3100
