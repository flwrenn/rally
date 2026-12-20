import { isCalendarDate, isLoggedSessionId, isPlannedSessionId, SPORTS } from "@rally/engine";
import { z } from "zod";
import { planEntry, tierChange } from "./planned-session";

const listedPlan = z.object({
  ...planEntry.shape,
  ...tierChange.shape,
  sport: z.enum(SPORTS),
});
export type ListedPlan = z.infer<typeof listedPlan>;

const rating = z.number().optional();

const listedLog = z.object({
  id: z.unknown().refine(isLoggedSessionId),
  date: z.string(),
  sport: z.enum(SPORTS),
  sportName: z.string().optional(),
  sessionType: z.string(),
  minutes: z.number(),
  effort: z.number(),
  ratings: z.object({ breathing: rating, legs: rating, upperBody: rating }),
  plannedSessionId: z.unknown().refine(isPlannedSessionId).optional(),
});
export type ListedLog = z.infer<typeof listedLog>;

export const weekResponse = z.object({ planned: z.array(listedPlan), logged: z.array(listedLog) });
export type WeekRecord = z.infer<typeof weekResponse>;

const listedTotal = z.object({
  type: z.string(),
  day: z.unknown().refine(isCalendarDate),
  // Exact decimal text, kept as text so no digit is lost before it is shown.
  value: z.custom<`${number}`>(
    (value) => typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value),
  ),
  unit: z.string(),
});
export type ListedTotal = z.infer<typeof listedTotal>;

export const totalsResponse = z.object({ totals: z.array(listedTotal) });

/** The week as the page shows it. Totals that could not be read are "failed". */
export type WeekView = WeekRecord & { totals: ListedTotal[] | "failed" };

/**
 * Reads the week's sessions and totals through `read`, which takes an API path
 * and resolves to its JSON body. The sessions are the week, so it rejects when
 * they fail, and totals that fail only mark the totals.
 */
export async function readWeekRecord(read: (path: string) => Promise<unknown>): Promise<WeekView> {
  const [sessions, totals] = await Promise.allSettled([read("sessions"), read("daily-totals")]);
  if (sessions.status === "rejected") throw sessions.reason;
  const listed = totalsResponse.safeParse(totals.status === "fulfilled" ? totals.value : undefined);
  return {
    ...weekResponse.parse(sessions.value),
    totals: listed.success ? listed.data.totals : "failed",
  };
}

export type WeekEntry =
  /** A planned session, with the logged session that carried it out if one is in the week. */
  | { kind: "plan"; plan: ListedPlan; log: ListedLog | undefined }
  | { kind: "unplanned"; log: ListedLog }
  /**
   * A logged session whose planned session is not in the week's list: it is
   * dated in another week, or the two lists were read a moment apart.
   */
  | { kind: "plan-not-listed"; log: ListedLog };

/**
 * Pairs each logged session with the planned session it names, by id and never
 * by sport and type, so two Easy runs in one week stay apart. A pair sits on the
 * planned day. A plan has at most one logged session (D43).
 */
export function compareWeek({ planned, logged }: WeekRecord): Map<string, WeekEntry[]> {
  const days = new Map<string, WeekEntry[]>();
  function add(day: string, entry: WeekEntry) {
    days.set(day, [...(days.get(day) ?? []), entry]);
  }
  const plans = new Set<string>(planned.map((plan) => plan.id));
  const linked = new Map<string, ListedLog>();
  for (const log of logged) {
    if (log.plannedSessionId !== undefined && plans.has(log.plannedSessionId)) {
      linked.set(log.plannedSessionId, log);
    }
  }
  for (const plan of planned) {
    add(plan.date, { kind: "plan", plan, log: linked.get(plan.id) });
  }
  for (const log of logged) {
    if (log.plannedSessionId === undefined) add(log.date, { kind: "unplanned", log });
    else if (!plans.has(log.plannedSessionId)) add(log.date, { kind: "plan-not-listed", log });
  }
  return days;
}
