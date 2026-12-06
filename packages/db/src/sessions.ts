import type {
  CalendarDate,
  LoggedSession,
  PlannedSession,
  PlannedSessionId,
  UsableConfirmation,
  UserId,
} from "@rally/engine";
import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import { type Database, run } from "./database.ts";
import {
  loggedSessionColumns,
  loggedSessionFromRow,
  plannedSessionColumns,
  plannedSessionFromRow,
} from "./from-row.ts";
import { isMintedId } from "./ids.ts";
import { loggedSessions, plannedSessions } from "./schema.ts";
import { loggedSessionToRow, plannedSessionToRow } from "./to-row.ts";

/** Both ends are part of the range. */
export type DateRange = { readonly from: CalendarDate; readonly to: CalendarDate };

export type SaveLoggedSessionResult =
  | { readonly kind: "saved" }
  /** The planned session it names is not one of this user's usable planned sessions. */
  | { readonly kind: "planned-session-not-usable" };

// An unconfirmed row is never read (boundary 9). The usable states are listed,
// not the unusable one, so a state added later is unusable until it is added here.
const USABLE_CONFIRMATIONS = [
  "entered",
  "confirmed",
] as const satisfies readonly UsableConfirmation["kind"][];

function usablePlannedSessionsOf(userId: UserId) {
  return and(
    eq(plannedSessions.userId, userId),
    inArray(plannedSessions.confirmation, USABLE_CONFIRMATIONS),
  );
}

export async function savePlannedSession(db: Database, session: PlannedSession): Promise<void> {
  const row = plannedSessionToRow(session);
  await run(db, (driver) => driver.insert(plannedSessions).values(row));
}

export async function saveLoggedSession(
  db: Database,
  session: LoggedSession,
): Promise<SaveLoggedSessionResult> {
  // Taken before the lookup, so the row that is checked is the row that is written.
  const row = loggedSessionToRow(session);
  const { plannedSessionId, userId } = session;
  if (plannedSessionId !== undefined && !(await isUsable(db, userId, plannedSessionId))) {
    return { kind: "planned-session-not-usable" };
  }
  await run(db, (driver) => driver.insert(loggedSessions).values(row));
  return { kind: "saved" };
}

// Nothing deletes a planned session or takes its confirmation back, so one
// that is usable here is still usable when the insert that follows runs.
async function isUsable(db: Database, userId: UserId, id: PlannedSessionId): Promise<boolean> {
  if (!isMintedId(id)) return false;
  const rows = await run(db, (driver) =>
    driver
      .select({ id: plannedSessions.id })
      .from(plannedSessions)
      .where(and(eq(plannedSessions.id, id), usablePlannedSessionsOf(userId))),
  );
  return rows.length > 0;
}

export async function listPlannedSessions(
  db: Database,
  userId: UserId,
  range: DateRange,
): Promise<PlannedSession[]> {
  const rows = await run(db, (driver) =>
    driver
      .select(plannedSessionColumns)
      .from(plannedSessions)
      .where(
        and(
          usablePlannedSessionsOf(userId),
          gte(plannedSessions.date, range.from),
          lte(plannedSessions.date, range.to),
        ),
      )
      // created_at can tie, and then the id keeps the order the same on every read.
      .orderBy(asc(plannedSessions.date), asc(plannedSessions.createdAt), asc(plannedSessions.id)),
  );
  return rows.map(plannedSessionFromRow);
}

export async function listLoggedSessions(
  db: Database,
  userId: UserId,
  range: DateRange,
): Promise<LoggedSession[]> {
  const rows = await run(db, (driver) =>
    driver
      .select(loggedSessionColumns)
      .from(loggedSessions)
      .where(
        and(
          eq(loggedSessions.userId, userId),
          gte(loggedSessions.date, range.from),
          lte(loggedSessions.date, range.to),
        ),
      )
      .orderBy(asc(loggedSessions.date), asc(loggedSessions.createdAt), asc(loggedSessions.id)),
  );
  return rows.map(loggedSessionFromRow);
}
