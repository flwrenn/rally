import type { LoggedSession, PlannedSession } from "@rally/engine";
import type { loggedSessions, plannedSessions } from "./schema.ts";

// The engine's types become rows here. A value the type leaves out is null in
// its column. created_at is the database's to set.

export function plannedSessionToRow(session: PlannedSession): typeof plannedSessions.$inferInsert {
  return {
    id: session.id,
    userId: session.userId,
    date: session.date,
    sport: session.sport,
    sportName: session.sportName ?? null,
    sessionType: session.sessionType,
    tier: session.tier,
    minutes: session.minutes,
    confirmation: session.confirmation.kind,
    confirmedAt:
      session.confirmation.kind === "confirmed" ? session.confirmation.confirmedAt : null,
  };
}

export function loggedSessionToRow(session: LoggedSession): typeof loggedSessions.$inferInsert {
  return {
    id: session.id,
    userId: session.userId,
    date: session.date,
    sport: session.sport,
    sportName: session.sportName ?? null,
    sessionType: session.sessionType,
    minutes: session.minutes,
    effort: session.effort,
    breathing: session.ratings.breathing ?? null,
    legs: session.ratings.legs ?? null,
    upperBody: session.ratings.upperBody ?? null,
    fingers: session.ratings.fingers ?? null,
    plannedSessionId: session.plannedSessionId ?? null,
  };
}
