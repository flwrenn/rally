import type {
  LoggedSession,
  LoggedSessionId,
  PlannedSession,
  PlannedSessionId,
  UserId,
} from "@rally/engine";
import { and, eq, sql } from "drizzle-orm";
import { type Database, run, type Transaction } from "./database.ts";
import {
  loggedSessionColumns,
  loggedSessionFromRow,
  plannedSessionColumns,
  plannedSessionFromRow,
  type Stored,
} from "./from-row.ts";
import { isMintedId } from "./ids.ts";
import { deletedLoggedSessions, loggedSessions, plannedSessions } from "./schema.ts";
import { nextLogRevision, usablePlannedSessionsOf } from "./sessions.ts";
import { loggedSessionToRow, plannedSessionToRow } from "./to-row.ts";

// A change or a delete names the revision it saw. So one that arrives late, or
// that another client overtook, is refused and undoes nothing. Each function
// locks a planned session before its log, as `movePlanLink` does.

/** The session is not one of this user's, or not any more. */
type NotFound = { readonly kind: "not-found" };
/** The session was changed since the revision that the request names. */
type Overtaken<T> = { readonly kind: "overtaken"; readonly session: Stored<T> };

export type ChangeLoggedSessionResult =
  | { readonly kind: "changed"; readonly session: Stored<LoggedSession> }
  | NotFound
  | Overtaken<LoggedSession>;

export type ChangePlannedSessionResult =
  | {
      readonly kind: "changed";
      readonly session: Stored<PlannedSession>;
      /** The log that carries it out, when it took the new sport or session type. */
      readonly log?: Stored<LoggedSession>;
    }
  | NotFound
  | Overtaken<PlannedSession>;

export type DeleteLoggedSessionResult =
  | { readonly kind: "deleted" }
  | NotFound
  | Overtaken<LoggedSession>;

export type DeletePlannedSessionResult =
  | {
      readonly kind: "deleted";
      /** The log that carried it out. It stays, as unplanned. */
      readonly log?: Stored<LoggedSession>;
    }
  | NotFound
  | Overtaken<PlannedSession>;

/** Holds a logged session until the transaction ends. */
async function lockLog(
  tx: Transaction,
  userId: UserId,
  id: LoggedSessionId,
): Promise<Stored<LoggedSession> | undefined> {
  const rows = await tx
    .select(loggedSessionColumns)
    .from(loggedSessions)
    .where(and(eq(loggedSessions.id, id), eq(loggedSessions.userId, userId)))
    .for("update");
  return rows.map(loggedSessionFromRow)[0];
}

/** Holds a usable planned session until the transaction ends. */
async function lockPlanned(
  tx: Transaction,
  userId: UserId,
  id: PlannedSessionId,
): Promise<Stored<PlannedSession> | undefined> {
  const rows = await tx
    .select(plannedSessionColumns)
    .from(plannedSessions)
    .where(and(eq(plannedSessions.id, id), usablePlannedSessionsOf(userId)))
    .for("update");
  return rows.map(plannedSessionFromRow)[0];
}

function holds<Row extends object>(stored: Row, next: Partial<Row>): boolean {
  return (Object.keys(next) as (keyof Row)[]).every((column) => stored[column] === next[column]);
}

/**
 * Gives a logged session the values of `session`. Its link to a planned session
 * stays as it is stored. A repeat of a change that was made changes nothing.
 */
export async function changeLoggedSession(
  db: Database,
  session: LoggedSession,
  revision: number,
): Promise<ChangeLoggedSessionResult> {
  if (!isMintedId(session.id)) return { kind: "not-found" };
  const { plannedSessionId: _, ...next } = loggedSessionToRow(session);
  return run(db, (driver) =>
    driver.transaction(async (tx) => {
      const stored = await lockLog(tx, session.userId, session.id);
      if (stored === undefined) return { kind: "not-found" };
      if (holds(loggedSessionToRow(stored), next)) return { kind: "changed", session: stored };
      if (stored.revision !== revision) return { kind: "overtaken", session: stored };
      return { kind: "changed", session: await updateLog(tx, session.id, next) };
    }),
  );
}

/** Changes a log that the transaction holds. */
async function updateLog(
  tx: Transaction,
  id: LoggedSessionId,
  values: Partial<typeof loggedSessions.$inferInsert>,
): Promise<Stored<LoggedSession>> {
  const [row] = await tx
    .update(loggedSessions)
    .set({ ...values, ...nextLogRevision })
    .where(eq(loggedSessions.id, id))
    .returning(loggedSessionColumns);
  if (row === undefined) throw new Error("a log that was held is gone");
  return loggedSessionFromRow(row);
}

type Named = Pick<PlannedSession, "sport" | "sportName" | "sessionType">;

function sameName(a: Named, b: Named): boolean {
  return a.sport === b.sport && a.sportName === b.sportName && a.sessionType === b.sessionType;
}

/**
 * Gives a planned session the values of `session`. Its confirmation stays as it
 * is stored. A new sport or session type goes to its log too, if the log had
 * the old one. A repeat of a change that was made changes nothing.
 */
export async function changePlannedSession(
  db: Database,
  session: PlannedSession,
  revision: number,
): Promise<ChangePlannedSessionResult> {
  if (!isMintedId(session.id)) return { kind: "not-found" };
  const { confirmation: _, confirmedAt: __, ...next } = plannedSessionToRow(session);
  return run(db, (driver) =>
    driver.transaction(async (tx) => {
      const stored = await lockPlanned(tx, session.userId, session.id);
      if (stored === undefined) return { kind: "not-found" };
      if (holds(plannedSessionToRow(stored), next)) return { kind: "changed", session: stored };
      if (stored.revision !== revision) return { kind: "overtaken", session: stored };
      const [row] = await tx
        .update(plannedSessions)
        .set({ ...next, revision: sql`${plannedSessions.revision} + 1` })
        .where(eq(plannedSessions.id, session.id))
        .returning(plannedSessionColumns);
      if (row === undefined) throw new Error("a planned session that was held is gone");
      const changed = plannedSessionFromRow(row);
      if (sameName(stored, changed)) return { kind: "changed", session: changed };

      const logs = await tx
        .select(loggedSessionColumns)
        .from(loggedSessions)
        .where(eq(loggedSessions.plannedSessionId, session.id))
        .for("update");
      const log = logs.map(loggedSessionFromRow)[0];
      if (log === undefined || !sameName(log, stored)) return { kind: "changed", session: changed };
      const { sport, sportName, sessionType } = next;
      const renamed = await updateLog(tx, log.id, { sport, sportName, sessionType });
      return { kind: "changed", session: changed, log: renamed };
    }),
  );
}

/** Deletes a logged session and keeps its id, so that a late save does not bring it back. */
export async function deleteLoggedSession(
  db: Database,
  userId: UserId,
  id: LoggedSessionId,
  revision: number,
): Promise<DeleteLoggedSessionResult> {
  if (!isMintedId(id)) return { kind: "not-found" };
  return run(db, (driver) =>
    driver.transaction(async (tx) => {
      const stored = await lockLog(tx, userId, id);
      if (stored === undefined) return { kind: "not-found" };
      if (stored.revision !== revision) return { kind: "overtaken", session: stored };
      await tx.insert(deletedLoggedSessions).values({ userId, id });
      await tx.delete(loggedSessions).where(eq(loggedSessions.id, id));
      return { kind: "deleted" };
    }),
  );
}

/** Deletes a planned session. The log that carried it out stays, as unplanned. */
export async function deletePlannedSession(
  db: Database,
  userId: UserId,
  id: PlannedSessionId,
  revision: number,
): Promise<DeletePlannedSessionResult> {
  if (!isMintedId(id)) return { kind: "not-found" };
  return run(db, (driver) =>
    driver.transaction(async (tx) => {
      const stored = await lockPlanned(tx, userId, id);
      if (stored === undefined) return { kind: "not-found" };
      if (stored.revision !== revision) return { kind: "overtaken", session: stored };
      const rows = await tx
        .update(loggedSessions)
        .set({ plannedSessionId: null, ...nextLogRevision })
        .where(eq(loggedSessions.plannedSessionId, id))
        .returning(loggedSessionColumns);
      await tx.delete(plannedSessions).where(eq(plannedSessions.id, id));
      const log = rows.map(loggedSessionFromRow)[0];
      return { kind: "deleted", ...(log && { log }) };
    }),
  );
}
