import {
  type DailyTotal,
  type DailyTotalInput,
  type HealthSample,
  type LoggedSession,
  type Parsed,
  type PlannedSession,
  type PlannedSessionInput,
  toDailyTotal,
  toHealthSample,
  toLoggedSession,
  toPlannedSession,
} from "@rally/engine";
import { getTableColumns, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { unreadableRow } from "./database.ts";
import { dailyTotals, healthSamples, loggedSessions, plannedSessions } from "./schema.ts";

// Rows become the engine's types here, through the engine's own constructors.
// No rule of the record is written in this file. A row a constructor refuses
// means the database holds what the record cannot, which is a bug.

/** A session as it is stored. Its revision rises with each change of what it holds. */
export type Stored<T> = T & { readonly revision: number };

type PlannedSessionRow = typeof plannedSessions.$inferSelect;
type LoggedSessionRow = typeof loggedSessions.$inferSelect;

// PostgreSQL writes a date and a timestamp as text in the session's date
// style and time zone, and a host may set either (boundary 11). So the server
// writes the engine's CalendarDate and Instant forms itself.
// The cast keeps to_char off its timestamptz form, which would move the date
// to local midnight first: in Pacific/Apia, 2011-12-30 came back as 2011-12-31.
const calendarDate = (column: PgColumn) => sql<string>`to_char(${column}::timestamp, 'YYYY-MM-DD')`;

/** What to select for `plannedSessionFromRow`. */
export const plannedSessionColumns = {
  ...getTableColumns(plannedSessions),
  date: calendarDate(plannedSessions.date),
  confirmedAt: sql<
    string | null
  >`to_char(${plannedSessions.confirmedAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`,
};

/** What to select for `loggedSessionFromRow`. */
export const loggedSessionColumns = {
  ...getTableColumns(loggedSessions),
  date: calendarDate(loggedSessions.date),
};

function accepted<T>(what: string, parsed: Parsed<T>): T {
  if (parsed.ok) return parsed.value;
  const issues = parsed.issues.map((issue) => `${issue.field} ${issue.problem}`).join(", ");
  throw unreadableRow(`the database holds ${what} that the record cannot: ${issues}`);
}

function confirmationFromRow(row: PlannedSessionRow): PlannedSessionInput["confirmation"] {
  if (row.confirmation === "entered") return { kind: "entered" };
  if (row.confirmation === "confirmed") {
    // The engine refuses the empty text, as it refuses any time it cannot read.
    return { kind: "confirmed", confirmedAt: row.confirmedAt ?? "" };
  }
  throw unreadableRow(
    `planned session ${row.id} is ${row.confirmation}, and only a usable one may be read`,
  );
}

export function plannedSessionFromRow(row: PlannedSessionRow): Stored<PlannedSession> {
  const session = accepted(
    `a planned session ${row.id}`,
    toPlannedSession({
      id: row.id,
      userId: row.userId,
      date: row.date,
      sport: row.sport,
      sportName: row.sportName ?? undefined,
      sessionType: row.sessionType,
      tier: row.tier,
      minutes: row.minutes,
      confirmation: confirmationFromRow(row),
    }),
  );
  return { ...session, revision: row.revision };
}

export function loggedSessionFromRow(row: LoggedSessionRow): Stored<LoggedSession> {
  const session = accepted(
    `a logged session ${row.id}`,
    toLoggedSession({
      id: row.id,
      userId: row.userId,
      date: row.date,
      sport: row.sport,
      sportName: row.sportName ?? undefined,
      sessionType: row.sessionType,
      minutes: row.minutes,
      effort: row.effort,
      ratings: {
        breathing: row.breathing ?? undefined,
        legs: row.legs ?? undefined,
        upperBody: row.upperBody ?? undefined,
      },
      plannedSessionId: row.plannedSessionId ?? undefined,
    }),
  );
  return { ...session, revision: row.revision };
}

/** What to select for `sampleFromRow`. */
export const sampleColumns = {
  start: healthSamples.start,
  end: healthSamples.end,
  source: healthSamples.source,
  value: healthSamples.value,
  unit: healthSamples.unit,
  duration: healthSamples.duration,
  name: healthSamples.name,
};

export function sampleFromRow(row: HealthSample): HealthSample {
  const parsed = toHealthSample(row);
  if (!parsed.ok) throw unreadableRow("the database holds an invalid Health sample");
  return parsed.value;
}

/** What to select for `dailyTotalFromRow`. */
export const dailyTotalColumns = {
  type: dailyTotals.type,
  day: calendarDate(dailyTotals.day),
  source: dailyTotals.source,
  value: dailyTotals.value,
  unit: dailyTotals.unit,
  samples: dailyTotals.samples,
};

// A total has no id, so the error names only the refused fields and no value.
export function dailyTotalFromRow(row: DailyTotalInput): DailyTotal {
  return accepted("a daily total", toDailyTotal(row));
}
