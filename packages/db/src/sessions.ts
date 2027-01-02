import type {
  CalendarDate,
  LoggedSession,
  LoggedSessionId,
  PlannedSession,
  PlannedSessionId,
  UsableConfirmation,
  UserId,
} from "@rally/engine";
import { and, asc, eq, gte, inArray, lte, type SQL, sql } from "drizzle-orm";
import { type Database, DatabaseError, type Driver, run, type Transaction } from "./database.ts";
import {
  loggedSessionColumns,
  loggedSessionFromRow,
  plannedSessionColumns,
  plannedSessionFromRow,
  type Stored,
} from "./from-row.ts";
import { isMintedId } from "./ids.ts";
import { deletedLoggedSessions, loggedSessions, plannedSessions } from "./schema.ts";
import { loggedSessionToRow, plannedSessionToRow } from "./to-row.ts";

/** Both ends are part of the range. */
export type DateRange = { readonly from: CalendarDate; readonly to: CalendarDate };

export type SavePlannedSessionResult =
  | { readonly kind: "saved" }
  /** An earlier request saved the planned session with this id. It is returned as it is stored. */
  | { readonly kind: "already-saved"; readonly session: Stored<PlannedSession> };

export type SaveLoggedSessionResult =
  | { readonly kind: "saved" }
  /** An earlier request saved the log with this id. It is returned as it is stored. */
  | { readonly kind: "already-saved"; readonly session: Stored<LoggedSession> }
  /** The log with this id was deleted, and it does not come back. */
  | { readonly kind: "deleted" }
  /** The planned session it names is not one of this user's usable planned sessions. */
  | { readonly kind: "planned-session-not-usable" }
  /** Another logged session already carried out the planned session it names (D43). */
  | { readonly kind: "planned-session-already-logged" };

export type FindLoggedSessionResult =
  | { readonly kind: "found"; readonly session: Stored<LoggedSession> }
  /** A log was saved under this id and deleted since. */
  | { readonly kind: "deleted" }
  | { readonly kind: "not-found" };

export type SaveAttemptResult =
  | { readonly kind: "saved" }
  /** An earlier request saved the log with this id. It is returned as it is stored. */
  | { readonly kind: "already-saved"; readonly session: Stored<LoggedSession> }
  /** The log with this id was deleted, and it does not come back. */
  | { readonly kind: "deleted" }
  /** The planned session it names is not one of this user's usable planned sessions. */
  | { readonly kind: "planned-session-not-usable" }
  /** Another logged session than the one it takes the place of is on the planned session, or none. */
  | { readonly kind: "first-not-on-plan"; readonly onPlan?: Stored<LoggedSession> };

export type MovePlanLinkResult =
  /** The logged session carries out the planned session now, and may have done so before. */
  | { readonly kind: "linked" }
  /** The planned session is not one of this user's usable planned sessions. */
  | { readonly kind: "planned-session-not-usable" }
  /** Another logged session than the one it takes the place of is on the planned session, or none. */
  | { readonly kind: "first-not-on-plan"; readonly onPlan?: Stored<LoggedSession> }
  /** The logged session is not one of this user's. */
  | { readonly kind: "logged-session-not-found" }
  /** The logged session carries out another planned session, which would lose its log. */
  | { readonly kind: "logged-session-linked-elsewhere" };

// The names of the constraints in schema.ts.
const ONE_LOG_PER_PLANNED_SESSION = "logged_sessions_planned_session_id_unique";
const ONE_LOG_PER_ID = "logged_sessions_pkey";

const UNIQUE_VIOLATION = "23505";

// An unconfirmed row is never read (boundary 9). The usable states are listed,
// not the unusable one, so a state added later is unusable until it is added here.
const USABLE_CONFIRMATIONS = [
  "entered",
  "confirmed",
] as const satisfies readonly UsableConfirmation["kind"][];

export function usablePlannedSessionsOf(userId: UserId) {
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

export async function savePlannedSession(
  db: Database,
  session: PlannedSession,
): Promise<SavePlannedSessionResult> {
  mustBeMinted(session.id);
  const row = plannedSessionToRow(session);
  try {
    await run(db, (driver) => driver.insert(plannedSessions).values(row));
    return { kind: "saved" };
  } catch (error) {
    // The constraints decide, not a lookup, so two saves at once cannot both win. A repeat breaks
    // two of them, and which one PostgreSQL names can change when a backup is restored.
    if (!(error instanceof DatabaseError) || error.sqlState !== UNIQUE_VIOLATION) throw error;
    const { id, userId } = session;
    const rows = await run(db, (driver) =>
      driver
        .select(plannedSessionColumns)
        .from(plannedSessions)
        .where(and(eq(plannedSessions.id, id), usablePlannedSessionsOf(userId))),
    );
    const earlier = rows.map(plannedSessionFromRow)[0];
    // The id of another user's session ends here, and the error says nothing about that session.
    if (earlier === undefined) throw error;
    return { kind: "already-saved", session: earlier };
  }
}

export async function saveLoggedSession(
  db: Database,
  session: LoggedSession,
): Promise<SaveLoggedSessionResult> {
  mustBeMinted(session.id);
  // Taken before the lookup, so the row that is checked is the row that is written.
  const row = loggedSessionToRow(session);
  const { plannedSessionId, userId } = session;
  try {
    return await run(db, (driver) =>
      driver.transaction(async (tx) => {
        // The plan goes first, as in `saveAttempt`. In the other order, the two
        // waited for each other when they came with the same id.
        if (plannedSessionId !== undefined && !(await lockPlan(tx, userId, plannedSessionId))) {
          return (await earlierSave(tx, session)) ?? { kind: "planned-session-not-usable" };
        }
        return { kind: (await insertLog(tx, row, session)) ? "saved" : "deleted" };
      }),
    );
  } catch (error) {
    if (!(error instanceof DatabaseError)) throw error;
    // The constraints decide, not a lookup, so two saves at once cannot both win.
    const planTaken = error.constraint === ONE_LOG_PER_PLANNED_SESSION;
    if (planTaken || error.constraint === ONE_LOG_PER_ID) {
      // A repeat breaks both constraints, and PostgreSQL names only one.
      const earlier = await run(db, (driver) => earlierSave(driver, session));
      if (earlier !== undefined) return earlier;
    }
    if (planTaken) return { kind: "planned-session-already-logged" };
    // The id of another user's log ends here, and the error says nothing about that log.
    throw error;
  }
}

/** What became of the log that an earlier request saved under the id of `session`, if one did. */
async function earlierSave(
  driver: Driver,
  { userId, id }: LoggedSession,
): Promise<SaveLoggedSessionResult | undefined> {
  const earlier = await logById(driver, userId, id);
  switch (earlier.kind) {
    case "found":
      return { kind: "already-saved", session: earlier.session };
    case "deleted":
      return earlier;
    case "not-found":
      return undefined;
  }
}

/** What the record holds under the id of a log, whatever its day. */
export async function findLoggedSession(
  db: Database,
  userId: UserId,
  id: LoggedSessionId,
): Promise<FindLoggedSessionResult> {
  if (!isMintedId(id)) return { kind: "not-found" };
  return run(db, (driver) => logById(driver, userId, id));
}

// The log is read first. A delete between the two reads then still answers with one of them.
async function logById(
  driver: Driver,
  userId: UserId,
  id: LoggedSessionId,
): Promise<FindLoggedSessionResult> {
  const session = await logWhere(driver, userId, eq(loggedSessions.id, id));
  if (session !== undefined) return { kind: "found", session };
  return { kind: (await wasDeleted(driver, userId, id)) ? "deleted" : "not-found" };
}

/**
 * Writes a new log, and answers false when its id was deleted. The insert goes
 * first. It waits for a delete of the same id that is still running, so the
 * look that follows sees that delete. Looking first missed it, and the log came
 * back.
 */
async function insertLog(
  tx: Transaction,
  row: typeof loggedSessions.$inferInsert,
  { userId, id }: LoggedSession,
): Promise<boolean> {
  await tx.insert(loggedSessions).values(row);
  if (!(await wasDeleted(tx, userId, id))) return true;
  await tx.delete(loggedSessions).where(eq(loggedSessions.id, id));
  return false;
}

async function wasDeleted(driver: Driver, userId: UserId, id: LoggedSessionId): Promise<boolean> {
  const rows = await driver
    .select({ id: deletedLoggedSessions.id })
    .from(deletedLoggedSessions)
    .where(and(eq(deletedLoggedSessions.userId, userId), eq(deletedLoggedSessions.id, id)));
  return rows.length > 0;
}

async function logWhere(
  driver: Driver,
  userId: UserId,
  condition: SQL,
): Promise<Stored<LoggedSession> | undefined> {
  const rows = await driver
    .select(loggedSessionColumns)
    .from(loggedSessions)
    .where(and(condition, eq(loggedSessions.userId, userId)));
  return rows.map(loggedSessionFromRow)[0];
}

/** What each change of a log sets, its link to a planned session included. */
export const nextLogRevision = { revision: sql`${loggedSessions.revision} + 1` };

/**
 * Holds a usable planned session until the transaction ends, so that changes
 * of its link run one after the other. Answers false when there is none.
 */
async function lockPlan(tx: Transaction, userId: UserId, id: PlannedSessionId): Promise<boolean> {
  if (!isMintedId(id)) return false;
  const rows = await tx
    .select({ id: plannedSessions.id })
    .from(plannedSessions)
    .where(and(eq(plannedSessions.id, id), usablePlannedSessionsOf(userId)))
    .for("update");
  return rows.length > 0;
}

/** Makes `log` unplanned. Answers false when it is not on the plan, and then changes nothing. */
async function takeOffPlan(
  tx: Transaction,
  userId: UserId,
  plan: PlannedSessionId,
  log: LoggedSessionId,
): Promise<boolean> {
  const cleared = await tx
    .update(loggedSessions)
    .set({ plannedSessionId: null, ...nextLogRevision })
    .where(
      and(
        eq(loggedSessions.id, log),
        eq(loggedSessions.userId, userId),
        eq(loggedSessions.plannedSessionId, plan),
      ),
    )
    .returning({ id: loggedSessions.id });
  return cleared.length > 0;
}

async function logOnPlan(
  tx: Transaction,
  userId: UserId,
  plan: PlannedSessionId,
): Promise<{ onPlan?: Stored<LoggedSession> }> {
  const onPlan = await logWhere(tx, userId, eq(loggedSessions.plannedSessionId, plan));
  return onPlan ? { onPlan } : {};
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
      const isUsable = await lockPlan(tx, userId, plannedSessionId);
      const stored = await logWhere(tx, userId, eq(loggedSessions.id, session.id));
      if (stored !== undefined) return { kind: "already-saved", session: stored };
      if (!isUsable) {
        const isDeleted = await wasDeleted(tx, userId, session.id);
        return { kind: isDeleted ? "deleted" : "planned-session-not-usable" };
      }
      // Unplanned at first, because the first log still holds the plan.
      if (!(await insertLog(tx, { ...row, plannedSessionId: null }, session))) {
        return { kind: "deleted" };
      }
      if (!(await takeOffPlan(tx, userId, plannedSessionId, first))) {
        await tx.delete(loggedSessions).where(eq(loggedSessions.id, session.id));
        return { kind: "first-not-on-plan", ...(await logOnPlan(tx, userId, plannedSessionId)) };
      }
      await tx
        .update(loggedSessions)
        .set({ plannedSessionId })
        .where(eq(loggedSessions.id, session.id));
      return { kind: "saved" };
    }),
  );
}

/**
 * Moves a planned session's link from `first`, the log that holds it, to
 * another log, as from an aborted attempt to its redo (D43). Both logs stay.
 */
export async function movePlanLink(
  db: Database,
  userId: UserId,
  plannedSessionId: PlannedSessionId,
  loggedSessionId: LoggedSessionId,
  first: LoggedSessionId,
): Promise<MovePlanLinkResult> {
  if (!isMintedId(plannedSessionId)) return { kind: "planned-session-not-usable" };
  if (!isMintedId(loggedSessionId)) return { kind: "logged-session-not-found" };
  if (!isMintedId(first)) return { kind: "first-not-on-plan" };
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
      if (!(await takeOffPlan(tx, userId, plannedSessionId, first))) {
        return { kind: "first-not-on-plan", ...(await logOnPlan(tx, userId, plannedSessionId)) };
      }
      await tx
        .update(loggedSessions)
        .set({ plannedSessionId, ...nextLogRevision })
        .where(target);
      return { kind: "linked" };
    }),
  );
}

export async function listPlannedSessions(
  db: Database,
  userId: UserId,
  range: DateRange,
): Promise<Stored<PlannedSession>[]> {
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
): Promise<Stored<LoggedSession>[]> {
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
