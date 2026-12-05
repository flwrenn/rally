// THROWAWAY trial repository (Drizzle 0.45). Rows in, record types out.
import type { LoggedSession, Plan, PlannedSession, RecordRepository, Sport } from "@rally/engine";
import { and, asc, between, eq, isNotNull, or } from "drizzle-orm";
import type { PgAsyncDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { loggedSessions, plannedSessions, plans } from "./schema.ts";

// Any Postgres driver Drizzle wraps: node-postgres, postgres.js, or PGlite.
export type Db = PgAsyncDatabase<PgQueryResultHKT>;

function only<T>(rows: T[]): T {
  const row = rows[0];
  if (row === undefined || rows.length !== 1)
    throw new Error(`expected one row, got ${rows.length}`);
  return row;
}

// Drizzle's string mode returns Postgres text, "2026-01-05 10:00:00+00", not ISO 8601.
function iso(pgText: string): string {
  return new Date(pgText).toISOString();
}

function toSport(row: { sportKind: Sport["kind"]; sportName: string | null }): Sport {
  if (row.sportKind !== "other") return { kind: row.sportKind };
  if (row.sportName === null) throw new Error("an 'other' sport has no name");
  return { kind: "other", name: row.sportName };
}

function sportColumns(sport: Sport) {
  return { sportKind: sport.kind, sportName: sport.kind === "other" ? sport.name : null };
}

function toPlan(row: typeof plans.$inferSelect): Plan {
  if (row.origin === "entered")
    return { id: row.id, userId: row.userId, origin: { kind: "entered" } };
  if (row.confirmedAt === null) throw new Error("an unconfirmed plan is not a plan yet");
  return {
    id: row.id,
    userId: row.userId,
    origin: { kind: "extracted", confirmedAt: iso(row.confirmedAt) },
  };
}

function toPlanned(row: typeof plannedSessions.$inferSelect): PlannedSession {
  return {
    id: row.id,
    planId: row.planId,
    date: row.date,
    sport: toSport(row),
    sessionType: row.sessionType,
    tier: row.tier,
    minutes: row.minutes,
  };
}

function toLogged(row: typeof loggedSessions.$inferSelect): LoggedSession {
  return {
    id: row.id,
    userId: row.userId,
    date: row.date,
    sport: toSport(row),
    sessionType: row.sessionType,
    minutes: row.minutes,
    effort: row.effort,
    ratings: {
      breathing: row.breathing,
      legs: row.legs,
      upperBody: row.upperBody,
      fingers: row.fingers,
    },
    plannedSessionId: row.plannedSessionId,
    loggedAt: iso(row.loggedAt),
  };
}

export function recordRepository(db: Db): RecordRepository {
  return {
    async createEnteredPlan(userId) {
      return toPlan(only(await db.insert(plans).values({ userId, origin: "entered" }).returning()));
    },
    async createExtractedPlan(userId) {
      const row = only(await db.insert(plans).values({ userId, origin: "extracted" }).returning());
      return { id: row.id, userId: row.userId, confirmation: "unconfirmed" };
    },
    async confirmPlan(userId, planId, at) {
      const rows = await db
        .update(plans)
        .set({ confirmedAt: at })
        .where(and(eq(plans.id, planId), eq(plans.userId, userId), eq(plans.origin, "extracted")))
        .returning();
      return toPlan(only(rows));
    },
    async addPlannedSession(session) {
      const rows = await db
        .insert(plannedSessions)
        .values({
          planId: session.planId,
          date: session.date,
          ...sportColumns(session.sport),
          sessionType: session.sessionType,
          tier: session.tier,
          minutes: session.minutes,
        })
        .returning();
      return toPlanned(only(rows));
    },
    async logSession(session) {
      const rows = await db
        .insert(loggedSessions)
        .values({
          userId: session.userId,
          date: session.date,
          ...sportColumns(session.sport),
          sessionType: session.sessionType,
          minutes: session.minutes,
          effort: session.effort,
          ...session.ratings,
          plannedSessionId: session.plannedSessionId,
        })
        .returning();
      return toLogged(only(rows));
    },
    async week(userId, from, to) {
      const planned = await db
        .select({ session: plannedSessions })
        .from(plannedSessions)
        .innerJoin(plans, eq(plannedSessions.planId, plans.id))
        .where(
          and(
            eq(plans.userId, userId),
            between(plannedSessions.date, from, to),
            // Boundary 9: an extracted plan counts only once it is confirmed.
            or(eq(plans.origin, "entered"), isNotNull(plans.confirmedAt)),
          ),
        )
        .orderBy(asc(plannedSessions.date));
      const logged = await db
        .select()
        .from(loggedSessions)
        .where(and(eq(loggedSessions.userId, userId), between(loggedSessions.date, from, to)))
        .orderBy(asc(loggedSessions.date));
      return {
        planned: planned.map((row) => toPlanned(row.session)),
        logged: logged.map(toLogged),
      };
    },
  };
}
