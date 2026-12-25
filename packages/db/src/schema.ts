import { type Confirmation, SPORTS, type Sport, TIERS } from "@rally/engine";
import { type SQL, sql } from "drizzle-orm";
import {
  bigint,
  check,
  date,
  foreignKey,
  index,
  integer,
  numeric,
  type PgColumn,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

const healthTime = (name: string) =>
  timestamp(name, { withTimezone: true, precision: 3 }).notNull();

export const healthReads = pgTable(
  "health_reads",
  {
    userId: text("user_id").notNull(),
    type: text("type").notNull(),
    readAt: healthTime("read_at"),
    receivedAt: healthTime("received_at"),
    file: text("file").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.type] })],
);

export const healthSamples = pgTable(
  "health_samples",
  {
    // Two identical samples are distinct observations. Health supplies no id.
    id: bigint("id", { mode: "bigint" }).primaryKey().generatedAlwaysAsIdentity(),
    userId: text("user_id").notNull(),
    type: text("type").notNull(),
    // Index the instant, but keep the phone's offsets for daily totals.
    startedAt: healthTime("started_at"),
    start: text("start").notNull(),
    end: text("end").notNull(),
    source: text("source").notNull(),
    value: text("value").notNull(),
    unit: text("unit").notNull(),
    duration: text("duration").notNull(),
    name: text("name").notNull(),
  },
  (t) => [index("health_samples_user_type_start_idx").on(t.userId, t.type, t.startedAt)],
);

// Derived from health_samples, one source per type and day. Each write of
// samples recomputes the days it touched in the same transaction.
export const dailyTotals = pgTable(
  "daily_totals",
  {
    userId: text("user_id").notNull(),
    type: text("type").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    source: text("source").notNull(),
    // Exact, as the engine sums it. A float would round a long decimal.
    value: numeric("value", { mode: "string" }).notNull(),
    unit: text("unit").notNull(),
    samples: integer("samples").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.type, t.day] }),
    check("daily_totals_value_not_negative", sql`${t.value} >= 0`),
    check("daily_totals_samples_at_least_one", sql`${t.samples} >= 1`),
  ],
);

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

/** The revision of a session that nobody changed yet. */
export const FIRST_REVISION = 1;

// Not part of the record's types: it rises with each change of a session, so
// that a change or a delete can name the one it saw.
const revision = () => integer("revision").notNull().default(FIRST_REVISION);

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
    revision: revision(),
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
    plannedSessionId: uuid("planned_session_id"),
    createdAt: createdAt(),
    revision: revision(),
  },
  (t) => [
    ...sessionChecks("logged_sessions", t),
    ratingCheck("logged_sessions_effort_0_to_10", t.effort),
    ratingCheck("logged_sessions_breathing_0_to_10", t.breathing),
    ratingCheck("logged_sessions_legs_0_to_10", t.legs),
    ratingCheck("logged_sessions_upper_body_0_to_10", t.upperBody),
    foreignKey({
      name: "logged_sessions_planned_session_of_same_user_fkey",
      columns: [t.plannedSessionId, t.userId],
      foreignColumns: [plannedSessions.id, plannedSessions.userId],
    }),
    // One logged session carries out a planned session, at most (D43). A unique
    // constraint leaves every row without a planned session alone.
    unique("logged_sessions_planned_session_id_unique").on(t.plannedSessionId),
    index("logged_sessions_user_id_date_idx").on(t.userId, t.date),
  ],
);

// The ids of deleted logs, so that a save that arrives late does not bring one
// back. Nothing else of the log is kept. A client picks the id of a log, so
// each user has ids of their own, and none can block another's save.
export const deletedLoggedSessions = pgTable(
  "deleted_logged_sessions",
  { userId: text("user_id").notNull(), id: uuid("id").notNull() },
  (t) => [primaryKey({ columns: [t.userId, t.id] })],
);
