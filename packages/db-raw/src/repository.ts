// THROWAWAY trial repository: SQL text through the driver, rows parsed with zod.
import type { LoggedSession, Plan, PlannedSession, RecordRepository, Sport } from "@rally/engine";
import { z } from "zod";

// The part of a driver this needs. PGlite has it natively, and `pg` needs a two-line wrapper.
export type Sql = {
  query(text: string, params: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
  exec(text: string): Promise<unknown>;
};

const instant = z.union([z.date(), z.string()]).transform((value) => new Date(value).toISOString());
// `pg` returns a date column as a Date at local midnight unless its type parser is replaced.
const day = z.union([z.date(), z.string()]).transform((value) =>
  typeof value === "string" ? value : `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`,
);
const rating = z.number().int().min(0).max(10);
const sportRow = {
  sport_kind: z.enum(["trail-running", "gym", "bouldering", "other"]),
  sport_name: z.string().nullable(),
};
const planRow = z.object({
  id: z.string(),
  user_id: z.string(),
  origin: z.enum(["entered", "extracted"]),
  confirmed_at: instant.nullable(),
});
const plannedRow = z.object({
  id: z.string(),
  plan_id: z.string(),
  date: day,
  ...sportRow,
  session_type: z.string(),
  tier: z.enum(["key", "supporting", "optional"]),
  minutes: z.number().int(),
});
const loggedRow = z.object({
  id: z.string(),
  user_id: z.string(),
  date: day,
  ...sportRow,
  session_type: z.string(),
  minutes: z.number().int(),
  effort: rating,
  breathing: rating.nullable(),
  legs: rating.nullable(),
  upper_body: rating.nullable(),
  fingers: rating.nullable(),
  planned_session_id: z.string().nullable(),
  logged_at: instant,
});

function only(rows: Record<string, unknown>[]): Record<string, unknown> {
  const row = rows[0];
  if (row === undefined || rows.length !== 1) throw new Error(`expected one row, got ${rows.length}`);
  return row;
}

function toSport(row: { sport_kind: Sport["kind"]; sport_name: string | null }): Sport {
  if (row.sport_kind !== "other") return { kind: row.sport_kind };
  if (row.sport_name === null) throw new Error("an 'other' sport has no name");
  return { kind: "other", name: row.sport_name };
}
const sportName = (sport: Sport) => (sport.kind === "other" ? sport.name : null);

function toPlan(raw: Record<string, unknown>): Plan {
  const row = planRow.parse(raw);
  if (row.origin === "entered") return { id: row.id, userId: row.user_id, origin: { kind: "entered" } };
  if (row.confirmed_at === null) throw new Error("an unconfirmed plan is not a plan yet");
  return { id: row.id, userId: row.user_id, origin: { kind: "extracted", confirmedAt: row.confirmed_at } };
}

function toPlanned(raw: Record<string, unknown>): PlannedSession {
  const row = plannedRow.parse(raw);
  return {
    id: row.id,
    planId: row.plan_id,
    date: row.date,
    sport: toSport(row),
    sessionType: row.session_type,
    tier: row.tier,
    minutes: row.minutes,
  };
}

function toLogged(raw: Record<string, unknown>): LoggedSession {
  const row = loggedRow.parse(raw);
  return {
    id: row.id,
    userId: row.user_id,
    date: row.date,
    sport: toSport(row),
    sessionType: row.session_type,
    minutes: row.minutes,
    effort: row.effort,
    ratings: { breathing: row.breathing, legs: row.legs, upperBody: row.upper_body, fingers: row.fingers },
    plannedSessionId: row.planned_session_id,
    loggedAt: row.logged_at,
  };
}

export function recordRepository(sql: Sql): RecordRepository {
  return {
    async createEnteredPlan(userId) {
      const result = await sql.query("insert into plans (user_id, origin) values ($1, 'entered') returning *", [userId]);
      return toPlan(only(result.rows));
    },
    async createExtractedPlan(userId) {
      const result = await sql.query("insert into plans (user_id, origin) values ($1, 'extracted') returning *", [userId]);
      const row = planRow.parse(only(result.rows));
      return { id: row.id, userId: row.user_id, confirmation: "unconfirmed" };
    },
    async confirmPlan(userId, planId, at) {
      const result = await sql.query(
        "update plans set confirmed_at = $3 where id = $1 and user_id = $2 and origin = 'extracted' returning *",
        [planId, userId, at],
      );
      return toPlan(only(result.rows));
    },
    async addPlannedSession(session) {
      const result = await sql.query(
        `insert into planned_sessions (plan_id, date, sport_kind, sport_name, session_type, tier, minutes)
         values ($1, $2, $3, $4, $5, $6, $7) returning *`,
        [session.planId, session.date, session.sport.kind, sportName(session.sport), session.sessionType, session.tier, session.minutes],
      );
      return toPlanned(only(result.rows));
    },
    async logSession(session) {
      const result = await sql.query(
        `insert into logged_sessions
           (user_id, date, sport_kind, sport_name, session_type, minutes, effort, breathing, legs, upper_body, fingers, planned_session_id)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) returning *`,
        [
          session.userId, session.date, session.sport.kind, sportName(session.sport), session.sessionType, session.minutes,
          session.effort, session.ratings.breathing, session.ratings.legs, session.ratings.upperBody, session.ratings.fingers,
          session.plannedSessionId,
        ],
      );
      return toLogged(only(result.rows));
    },
    async week(userId, from, to) {
      const planned = await sql.query(
        `select s.* from planned_sessions s join plans p on p.id = s.plan_id
         where p.user_id = $1 and s.date between $2 and $3
           and (p.origin = 'entered' or p.confirmed_at is not null)
         order by s.date`,
        [userId, from, to],
      );
      const logged = await sql.query(
        "select * from logged_sessions where user_id = $1 and date between $2 and $3 order by date",
        [userId, from, to],
      );
      return { planned: planned.rows.map(toPlanned), logged: logged.rows.map(toLogged) };
    },
  };
}
