import type {
  CalendarDate,
  LoggedSession,
  PlannedSession,
  PlannedSessionId,
  Tier,
  UsableConfirmation,
  UserId,
} from "@rally/engine";
import { and, asc, eq, gte, inArray, lte } from "drizzle-orm";
import { type Database, DatabaseError, run } from "./database.ts";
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
  | { readonly kind: "planned-session-not-usable" }
  /** Another logged session already carried out the planned session it names (D43). */
  | { readonly kind: "planned-session-already-logged" };

// The name of the unique constraint in schema.ts.
const ONE_LOG_PER_PLANNED_SESSION = "logged_sessions_planned_session_id_unique";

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

// The engine takes any text without whitespace as an id, and the column is a
// uuid: it refuses other text and rewrites an upper-case uuid, which would
// then come back under another id than the caller saved.
function mustBeMinted(id: string): void {
  if (!isMintedId(id)) {
    throw new Error("the session's id was not minted by this package, so it was not saved");
  }
}

export async function savePlannedSession(db: Database, session: PlannedSession): Promise<void> {
  mustBeMinted(session.id);
  const row = plannedSessionToRow(session);
  await run(db, (driver) => driver.insert(plannedSessions).values(row));
}

export async function updatePlannedSessionTier(
  db: Database,
  userId: UserId,
  id: PlannedSessionId,
  tier: Tier,
): Promise<boolean> {
  if (!isMintedId(id)) return false;
  const rows = await run(db, (driver) =>
    driver
      .update(plannedSessions)
      .set({ tier })
      .where(and(eq(plannedSessions.id, id), usablePlannedSessionsOf(userId)))
      .returning({ id: plannedSessions.id }),
  );
  return rows.length === 1;
}

export async function saveLoggedSession(
  db: Database,
  session: LoggedSession,
): Promise<SaveLoggedSessionResult> {
  mustBeMinted(session.id);
  // Taken before the lookup, so the row that is checked is the row that is written.
  const row = loggedSessionToRow(session);
  const { plannedSessionId, userId } = session;
  if (plannedSessionId !== undefined && !(await isUsable(db, userId, plannedSessionId))) {
    return { kind: "planned-session-not-usable" };
  }
  try {
    await run(db, (driver) => driver.insert(loggedSessions).values(row));
  } catch (error) {
    // The constraint decides, not a lookup, so two saves at once cannot both win.
    if (error instanceof DatabaseError && error.constraint === ONE_LOG_PER_PLANNED_SESSION) {
      return { kind: "planned-session-already-logged" };
    }
    throw error;
  }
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
