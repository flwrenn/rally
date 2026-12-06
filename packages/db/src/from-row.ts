import {
  type LoggedSession,
  type Parsed,
  type PlannedSession,
  type PlannedSessionInput,
  toLoggedSession,
  toPlannedSession,
} from "@rally/engine";
import { getTableColumns, sql } from "drizzle-orm";
import { type loggedSessions, plannedSessions } from "./schema.ts";

// Rows become the engine's types here, through the engine's own constructors.
// No rule of the record is written in this file. A row a constructor refuses
// means the database holds what the record cannot, which is a bug.

type PlannedSessionRow = typeof plannedSessions.$inferSelect;
type LoggedSessionRow = typeof loggedSessions.$inferSelect;

/**
 * What to select for `plannedSessionFromRow`. PostgreSQL writes a timestamp
 * as text in the session's time zone and date style, and JavaScript does not
 * promise to parse that text. So the server writes the engine's Instant form
 * itself, in UTC, whatever the host is set to (boundary 11).
 */
export const plannedSessionColumns = {
  ...getTableColumns(plannedSessions),
  confirmedAt: sql<
    string | null
  >`to_char(${plannedSessions.confirmedAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`,
};

function accepted<T>(what: string, id: string, parsed: Parsed<T>): T {
  if (parsed.ok) return parsed.value;
  const issues = parsed.issues.map((issue) => `${issue.field} ${issue.problem}`).join(", ");
  throw new Error(`the database holds ${what} ${id} that the record cannot: ${issues}`);
}

function confirmationFromRow(row: PlannedSessionRow): PlannedSessionInput["confirmation"] {
  if (row.confirmation === "entered") return { kind: "entered" };
  if (row.confirmation === "confirmed") {
    // The engine refuses the empty text, as it refuses any time it cannot read.
    return { kind: "confirmed", confirmedAt: row.confirmedAt ?? "" };
  }
  throw new Error(
    `planned session ${row.id} is ${row.confirmation}, and only a usable one may be read`,
  );
}

export function plannedSessionFromRow(row: PlannedSessionRow): PlannedSession {
  return accepted(
    "a planned session",
    row.id,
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
}

export function loggedSessionFromRow(row: LoggedSessionRow): LoggedSession {
  return accepted(
    "a logged session",
    row.id,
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
        fingers: row.fingers ?? undefined,
      },
      plannedSessionId: row.plannedSessionId ?? undefined,
    }),
  );
}
