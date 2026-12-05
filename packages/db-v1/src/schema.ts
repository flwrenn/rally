// THROWAWAY trial schema (Drizzle 0.45).
import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

const instant = (name: string) => timestamp(name, { withTimezone: true, mode: "string" });
const rating = (name: string) => smallint(name);

export const plans = pgTable(
  "plans",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id").notNull(),
    origin: text("origin", { enum: ["entered", "extracted"] }).notNull(),
    confirmedAt: instant("confirmed_at"),
    createdAt: instant("created_at").notNull().defaultNow(),
  },
  (t) => [
    check("plans_origin_known", sql`${t.origin} in ('entered', 'extracted')`),
    check(
      "plans_entered_has_no_confirmation",
      sql`${t.origin} = 'extracted' or ${t.confirmedAt} is null`,
    ),
    index("plans_user_idx").on(t.userId),
  ],
);

const sportColumns = {
  sportKind: text("sport_kind", {
    enum: ["trail-running", "gym", "bouldering", "other"],
  }).notNull(),
  sportName: text("sport_name"),
};

export const plannedSessions = pgTable(
  "planned_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    planId: uuid("plan_id")
      .notNull()
      .references(() => plans.id, { onDelete: "cascade" }),
    date: date("date", { mode: "string" }).notNull(),
    ...sportColumns,
    sessionType: text("session_type").notNull(),
    tier: text("tier", { enum: ["key", "supporting", "optional"] }).notNull(),
    minutes: integer("minutes").notNull(),
  },
  (t) => [
    check(
      "planned_sport_known",
      sql`${t.sportKind} in ('trail-running', 'gym', 'bouldering', 'other')`,
    ),
    check(
      "planned_sport_name_only_for_other",
      sql`(${t.sportKind} = 'other') = (${t.sportName} is not null)`,
    ),
    check("planned_tier_known", sql`${t.tier} in ('key', 'supporting', 'optional')`),
    check("planned_minutes_positive", sql`${t.minutes} > 0`),
    index("planned_plan_date_idx").on(t.planId, t.date),
  ],
);

export const loggedSessions = pgTable(
  "logged_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id").notNull(),
    date: date("date", { mode: "string" }).notNull(),
    ...sportColumns,
    sessionType: text("session_type").notNull(),
    minutes: integer("minutes").notNull(),
    effort: rating("effort").notNull(),
    breathing: rating("breathing"),
    legs: rating("legs"),
    upperBody: rating("upper_body"),
    fingers: rating("fingers"),
    plannedSessionId: uuid("planned_session_id").references(() => plannedSessions.id, {
      onDelete: "set null",
    }),
    loggedAt: instant("logged_at").notNull().defaultNow(),
  },
  (t) => [
    check(
      "logged_sport_known",
      sql`${t.sportKind} in ('trail-running', 'gym', 'bouldering', 'other')`,
    ),
    check(
      "logged_sport_name_only_for_other",
      sql`(${t.sportKind} = 'other') = (${t.sportName} is not null)`,
    ),
    check("logged_minutes_positive", sql`${t.minutes} > 0`),
    check("logged_effort_range", sql`${t.effort} between 0 and 10`),
    check("logged_breathing_range", sql`${t.breathing} between 0 and 10`),
    check("logged_legs_range", sql`${t.legs} between 0 and 10`),
    check("logged_upper_body_range", sql`${t.upperBody} between 0 and 10`),
    check("logged_fingers_range", sql`${t.fingers} between 0 and 10`),
    check(
      "logged_fingers_only_for_climbing",
      sql`${t.fingers} is null or ${t.sportKind} = 'bouldering'`,
    ),
    index("logged_user_date_idx").on(t.userId, t.date),
  ],
);
