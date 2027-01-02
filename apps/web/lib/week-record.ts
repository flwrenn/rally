import {
  isCalendarDate,
  isLoggedSessionId,
  isPlannedSessionId,
  SPORTS,
  TIERS,
} from "@rally/engine";
import { z } from "zod";
import { planChange, revision } from "./planned-session";

export const listedPlan = z.object({
  ...planChange.shape,
  sport: z.enum(SPORTS),
  tier: z.enum(TIERS),
});
export type ListedPlan = z.infer<typeof listedPlan>;

const rating = z.number().optional();

export const listedLog = z.object({
  id: z.unknown().refine(isLoggedSessionId),
  date: z.string(),
  sport: z.enum(SPORTS),
  sportName: z.string().optional(),
  sessionType: z.string(),
  minutes: z.number(),
  effort: z.number(),
  ratings: z.object({ breathing: rating, legs: rating, upperBody: rating }),
  plannedSessionId: z.unknown().refine(isPlannedSessionId).optional(),
  revision,
});
export type ListedLog = z.infer<typeof listedLog>;

export const weekResponse = z.object({ planned: z.array(listedPlan), logged: z.array(listedLog) });
export type WeekRecord = z.infer<typeof weekResponse>;

/** The log that carries out a plan, if it is among `logged`. */
export function logOn(planId: string, logged: readonly ListedLog[]): ListedLog | undefined {
  return logged.find(({ plannedSessionId }) => plannedSessionId === planId);
}

/** Whether `logged` lists a log on another plan than this one. */
export function onOtherPlan(log: ListedLog, plan: ListedPlan, logged: readonly ListedLog[]) {
  const planId = logged.find(({ id }) => id === log.id)?.plannedSessionId;
  return planId !== undefined && planId !== plan.id;
}

type Kind = Pick<ListedPlan, "sport" | "sportName" | "sessionType">;

/** Whether a log could be of a plan's session. Two sessions of one kind can still be different ones. */
export function sameKind(one: Kind, other: Kind): boolean {
  return (
    one.sport === other.sport &&
    one.sportName === other.sportName &&
    one.sessionType === other.sessionType
  );
}

const listedTotal = z.object({
  type: z.string(),
  day: z.unknown().refine(isCalendarDate),
  // Exact decimal text, kept as text so no digit is lost before it is shown.
  value: z.string().regex(/^\d+(?:\.\d+)?$/),
  unit: z.string(),
});
export type ListedTotal = z.infer<typeof listedTotal>;

export const totalsResponse = z.object({ totals: z.array(listedTotal) });

/**
 * The week's totals as `read` returns them, or "failed" when the read fails or
 * its body is not totals. It never rejects, so nutrition cannot fail the week.
 */
export async function readTotals(read: () => Promise<unknown>): Promise<ListedTotal[] | "failed"> {
  try {
    const listed = totalsResponse.safeParse(await read());
    return listed.success ? listed.data.totals : "failed";
  } catch {
    return "failed";
  }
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

/** Whether a session is Key. An unplanned log has no tier. */
export function isKey(entry: WeekEntry): boolean {
  return entry.kind === "plan" && entry.plan.tier === "key";
}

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
