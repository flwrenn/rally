import type {
  CalendarDate,
  LoggedSession,
  LoggedSessionId,
  PlannedSession,
  PlannedSessionId,
  Tier,
  UsableConfirmation,
  UserId,
} from "@rally/engine";
import { and, asc, eq, gte, inArray, lte, type SQL } from "drizzle-orm";
import { type Database, DatabaseError, run, type Transaction } from "./database.ts";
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
  /** An earlier request saved the log with this id. It is returned as it is stored. */
  | { readonly kind: "already-saved"; readonly session: LoggedSession }
  /** The planned session it names is not one of this user's usable planned sessions. */
  | { readonly kind: "planned-session-not-usable" }
  /** Another logged session already carried out the planned session it names (D43). */
  | { readonly kind: "planned-session-already-logged" };

export type SaveAttemptResult =
  | { readonly kind: "saved" }
  /** An earlier request saved the log with this id. It is returned as it is stored. */
  | { readonly kind: "already-saved"; readonly session: LoggedSession }
  /** The planned session it names is not one of this user's usable planned sessions. */
  | { readonly kind: "planned-session-not-usable" }
  /** Another logged session than the one it takes the place of is on the planned session, or none. */
  | { readonly kind: "first-not-on-plan"; readonly onPlan?: LoggedSession };

export type MovePlanLinkResult =
  /** The logged session carries out the planned session now, and may have done so before. */
  | { readonly kind: "linked" }
  /** The planned session is not one of this user's usable planned sessions. */
  | { readonly kind: "planned-session-not-usable" }
  /** No logged session carries out the planned session, so it has no link to move. */
  | { readonly kind: "planned-session-not-logged" }
  /** The logged session is not one of this user's. */
  | { readonly kind: "logged-session-not-found" }
  /** The logged session carries out another planned session, which would lose its log. */
  | { readonly kind: "logged-session-linked-elsewhere" };

// The name of the unique constraint in schema.ts.
const ONE_LOG_PER_PLANNED_SESSION = "logged_sessions_planned_session_id_unique";
const ONE_LOG_PER_ID = "logged_sessions_pkey";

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
    if (error instanceof DatabaseError && error.constraint === ONE_LOG_PER_ID) {
      const stored = await loggedSessionOf(db, userId, session.id);
      if (stored !== undefined) return { kind: "already-saved", session: stored };
    }
    // The id of another user's log ends here, and the error says nothing about that log.
    throw error;
  }
  return { kind: "saved" };
}

async function loggedSessionOf(
  db: Database,
  userId: UserId,
  id: LoggedSessionId,
): Promise<LoggedSession | undefined> {
  const rows = await run(db, (driver) =>
    driver
      .select(loggedSessionColumns)
      .from(loggedSessions)
      .where(and(eq(loggedSessions.id, id), eq(loggedSessions.userId, userId))),
  );
  return rows.map(loggedSessionFromRow)[0];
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

/**
 * Holds a usable planned session until the transaction ends, so that changes
 * of its link run one after the other. Answers false when there is none.
 */
async function lockPlan(tx: Transaction, userId: UserId, id: PlannedSessionId): Promise<boolean> {
  const rows = await tx
    .select({ id: plannedSessions.id })
    .from(plannedSessions)
    .where(and(eq(plannedSessions.id, id), usablePlannedSessionsOf(userId)))
    .for("update");
  return rows.length > 0;
}

/**
 * Saves another attempt at the planned session that `session` names, and puts
 * it in the place of `first` (D43). Both logs stay, and `first` becomes
 * unplanned. A session is saved once under its id, however often and however
 * late its request arrives, and wherever the plan has moved since.
 */
export async function saveAttempt(
  db: Database,
  session: LoggedSession,
  first: LoggedSessionId,
): Promise<SaveAttemptResult> {
  mustBeMinted(session.id);
  const row = loggedSessionToRow(session);
  const { plannedSessionId, userId } = session;
  if (plannedSessionId === undefined || !isMintedId(plannedSessionId)) {
    return { kind: "planned-session-not-usable" };
  }
  if (!isMintedId(first)) return { kind: "first-not-on-plan" };
  return run(db, (driver) =>
    driver.transaction(async (tx) => {
      const logWhere = async (condition: SQL): Promise<LoggedSession | undefined> => {
        const rows = await tx
          .select(loggedSessionColumns)
          .from(loggedSessions)
          .where(and(condition, eq(loggedSessions.userId, userId)));
        return rows.map(loggedSessionFromRow)[0];
      };
      if (!(await lockPlan(tx, userId, plannedSessionId))) {
        return { kind: "planned-session-not-usable" };
      }
      const stored = await logWhere(eq(loggedSessions.id, session.id));
      if (stored !== undefined) return { kind: "already-saved", session: stored };
      const cleared = await tx
        .update(loggedSessions)
        .set({ plannedSessionId: null })
        .where(
          and(
            eq(loggedSessions.id, first),
            eq(loggedSessions.userId, userId),
            eq(loggedSessions.plannedSessionId, plannedSessionId),
          ),
        )
        .returning({ id: loggedSessions.id });
      if (cleared.length === 0) {
        const onPlan = await logWhere(eq(loggedSessions.plannedSessionId, plannedSessionId));
        return { kind: "first-not-on-plan", ...(onPlan && { onPlan }) };
      }
      await tx.insert(loggedSessions).values(row);
      return { kind: "saved" };
    }),
  );
}

/**
 * Moves a planned session's link from the log that holds it to another log, as
 * from an aborted attempt to its redo (D43). Both logs stay.
 */
export async function movePlanLink(
  db: Database,
  userId: UserId,
  plannedSessionId: PlannedSessionId,
  loggedSessionId: LoggedSessionId,
): Promise<MovePlanLinkResult> {
  if (!isMintedId(plannedSessionId)) return { kind: "planned-session-not-usable" };
  if (!isMintedId(loggedSessionId)) return { kind: "logged-session-not-found" };
  return run(db, (driver) =>
    driver.transaction(async (tx) => {
      // A second move of the plan waits here and then reads the first one's
      // result. Without the lock it finds the old link gone, not the new one.
      if (!(await lockPlan(tx, userId, plannedSessionId))) {
        return { kind: "planned-session-not-usable" };
      }

      // Locked too, so that a move of another plan cannot link this log in between.
      const target = and(eq(loggedSessions.id, loggedSessionId), eq(loggedSessions.userId, userId));
      const [log] = await tx
        .select({ plannedSessionId: loggedSessions.plannedSessionId })
        .from(loggedSessions)
        .where(target)
        .for("update");
      if (log === undefined) return { kind: "logged-session-not-found" };
      if (log.plannedSessionId === plannedSessionId) return { kind: "linked" };
      if (log.plannedSessionId !== null) return { kind: "logged-session-linked-elsewhere" };

      // The old link goes first, because the unique constraint is checked at each statement.
      const cleared = await tx
        .update(loggedSessions)
        .set({ plannedSessionId: null })
        .where(
          and(
            eq(loggedSessions.plannedSessionId, plannedSessionId),
            eq(loggedSessions.userId, userId),
          ),
        )
        .returning({ id: loggedSessions.id });
      if (cleared.length === 0) return { kind: "planned-session-not-logged" };
      await tx.update(loggedSessions).set({ plannedSessionId }).where(target);
      return { kind: "linked" };
    }),
  );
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
