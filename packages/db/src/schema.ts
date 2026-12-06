import { type Confirmation, isClimbingSport, SPORTS, type Sport, TIERS } from "@rally/engine";
import { type SQL, sql } from "drizzle-orm";
import {
  check,
  date,
  foreignKey,
  index,
  integer,
  type PgColumn,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

const CONFIRMATIONS = [
  "entered",
  "unconfirmed",
  "confirmed",
] as const satisfies readonly Confirmation["kind"][];

// A CHECK takes no parameters, so each list is written into the SQL as
// literals. The lists come from the engine, so a new sport or tier is one
// generated ALTER and no second list to keep in step.
function literals<T extends string>(values: readonly T[]): SQL {
  return sql.raw(values.map((value) => `'${value.replaceAll("'", "''")}'`).join(", "));
}

const sessionColumns = () => ({
  id: uuid("id").primaryKey(),
  // The sign-in library of milestone 6 brings its own user ids (T8), so there
  // is no users table to reference yet.
  userId: text("user_id").notNull(),
  date: date("date", { mode: "string" }).notNull(),
  sport: text("sport", { enum: SPORTS }).notNull(),
  sportName: text("sport_name"),
  sessionType: text("session_type").notNull(),
  minutes: integer("minutes").notNull(),
});

// Not part of the record's types: it orders the sessions of one day.
const createdAt = () =>
  timestamp("created_at", { withTimezone: true, mode: "string" }).notNull().defaultNow();

type SessionColumns = { sport: PgColumn; sportName: PgColumn; minutes: PgColumn };

function sessionChecks(table: string, t: SessionColumns) {
  return [
    check(`${table}_sport_listed`, sql`${t.sport} in (${literals(SPORTS)})`),
    check(
      `${table}_sport_name_only_for_other`,
      sql`(${t.sport} = ${literals<Sport>(["other"])}) = (${t.sportName} is not null)`,
    ),
    check(`${table}_minutes_at_least_one`, sql`${t.minutes} >= 1`),
  ];
}

function ratingCheck(name: string, column: PgColumn) {
  return check(name, sql`${column} between 0 and 10`);
}

export const plannedSessions = pgTable(
  "planned_sessions",
  {
    ...sessionColumns(),
    tier: text("tier", { enum: TIERS }).notNull(),
    confirmation: text("confirmation", { enum: CONFIRMATIONS }).notNull(),
    // Precision 3, because the engine's Instant has milliseconds and a stored
    // time must come back equal.
    confirmedAt: timestamp("confirmed_at", { withTimezone: true, precision: 3, mode: "string" }),
    createdAt: createdAt(),
  },
  (t) => [
    ...sessionChecks("planned_sessions", t),
    check("planned_sessions_tier_listed", sql`${t.tier} in (${literals(TIERS)})`),
    check(
      "planned_sessions_confirmation_listed",
      sql`${t.confirmation} in (${literals(CONFIRMATIONS)})`,
    ),
    check(
      "planned_sessions_confirmed_at_only_when_confirmed",
      sql`(${t.confirmation} = ${literals<Confirmation["kind"]>(["confirmed"])}) = (${t.confirmedAt} is not null)`,
    ),
    // The target of the foreign key that keeps a logged session on its own
    // user's planned sessions.
    unique("planned_sessions_id_user_id_unique").on(t.id, t.userId),
    index("planned_sessions_user_id_date_idx").on(t.userId, t.date),
  ],
);

export const loggedSessions = pgTable(
  "logged_sessions",
  {
    ...sessionColumns(),
    effort: smallint("effort").notNull(),
    breathing: smallint("breathing"),
    legs: smallint("legs"),
    upperBody: smallint("upper_body"),
    fingers: smallint("fingers"),
    plannedSessionId: uuid("planned_session_id"),
    createdAt: createdAt(),
  },
  (t) => [
    ...sessionChecks("logged_sessions", t),
    ratingCheck("logged_sessions_effort_0_to_10", t.effort),
    ratingCheck("logged_sessions_breathing_0_to_10", t.breathing),
    ratingCheck("logged_sessions_legs_0_to_10", t.legs),
    ratingCheck("logged_sessions_upper_body_0_to_10", t.upperBody),
    ratingCheck("logged_sessions_fingers_0_to_10", t.fingers),
    check(
      "logged_sessions_fingers_only_for_climbing",
      sql`${t.fingers} is null or ${t.sport} in (${literals(SPORTS.filter(isClimbingSport))})`,
    ),
    foreignKey({
      name: "logged_sessions_planned_session_of_same_user_fkey",
      columns: [t.plannedSessionId, t.userId],
      foreignColumns: [plannedSessions.id, plannedSessions.userId],
    }),
    index("logged_sessions_user_id_date_idx").on(t.userId, t.date),
  ],
);
