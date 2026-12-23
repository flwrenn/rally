import { type AREAS, type Attempt, holds, newLogId } from "./log-entry";
import {
  type ListedLog,
  type ListedPlan,
  logOn,
  sameKind,
  type WeekEntry,
  type WeekRecord,
} from "./week-record";

/** The open day, and the session in it that was asked for, if one was. */
export type Open = { day: string; session?: string };

export type View =
  | { kind: "session"; entry: WeekEntry; index: number; entries: readonly WeekEntry[] }
  /** A day with no session to choose: it has none, or every one of them has a log. */
  | { kind: "day"; entries: readonly WeekEntry[] }
  | { kind: "week" };

type Days = ReadonlyMap<string, readonly WeekEntry[]>;

export function idOf(entry: WeekEntry): string {
  return entry.kind === "plan" ? entry.plan.id : entry.log.id;
}

/** What the ground shows. A day opens on its first session with no log. */
export function viewOf(days: Days, open: Open | undefined): View {
  if (open === undefined) return { kind: "week" };
  const entries = days.get(open.day) ?? [];
  const asked = entries.findIndex((entry) => idOf(entry) === open.session);
  const index = asked === -1 ? entries.findIndex(({ log }) => log === undefined) : asked;
  const entry = entries[index];
  return entry === undefined
    ? { kind: "day", entries }
    : { kind: "session", entry, index, entries };
}

/** The plans of the week that have no log in it, in the order of their days. */
export function unlogged(days: Days): ListedPlan[] {
  return [...days.values()]
    .flat()
    .flatMap((entry) => (entry.kind === "plan" && entry.log === undefined ? [entry.plan] : []))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** What the logging card holds before it is saved. Every value is the text of its field. */
export type LogDraft = {
  minutes: string;
  effort: string;
  date: string;
} & Record<(typeof AREAS)[number], string>;

/** Minutes start at the plan and effort starts blank (D45). The date starts at the planned day (D70). */
export function emptyDraft(plan: ListedPlan): LogDraft {
  return {
    minutes: `${plan.minutes}`,
    effort: "",
    date: plan.date,
    breathing: "",
    legs: "",
    upperBody: "",
  };
}

/** What the card of a plan holds, for its first log or for another attempt. */
export type Draft = { fields: LogDraft; attempt?: Attempt };

/** Another attempt is mostly logged on the day it is done, so its date starts today. */
export function attemptDraft(plan: ListedPlan, first: ListedLog, today: string): Draft {
  return { fields: { ...emptyDraft(plan), date: today }, attempt: { id: newLogId(), first } };
}

type Settled = {
  /** The drafts that still hold something to save, by plan. */
  open: Record<string, Draft>;
  /** The logs that were saved unseen, and whether their cards held something else. */
  saved: { log: ListedLog; changed: boolean }[];
};

/**
 * What the logs of a week that was read say about the drafts. An attempt is saved once its id is
 * listed, even when the answer was lost. Until then it takes the place of the log that is on the
 * plan now. The card of a first log is over once the plan has a log, whoever saved it.
 */
export function settleDrafts(
  drafts: Readonly<Record<string, Draft>>,
  { planned, logged }: WeekRecord,
): Settled {
  const settled: Settled = { open: {}, saved: [] };
  for (const [planId, draft] of Object.entries(drafts)) {
    const { fields, attempt } = draft;
    const entered = new Map(Object.entries(fields));
    const onPlan = logOn(planId, logged);
    if (attempt === undefined) {
      const plan = planned.find(({ id }) => id === planId);
      const untouched = plan !== undefined && unsavedIn(fields, plan) === undefined;
      if (onPlan === undefined) settled.open[planId] = draft;
      else if (!untouched && !holds(onPlan, entered))
        settled.saved.push({ log: onPlan, changed: true });
      continue;
    }
    const log = logged.find(({ id }) => id === attempt.id);
    if (log === undefined) {
      const first = onPlan ?? attempt.first;
      settled.open[planId] = { fields, attempt: { ...attempt, first } };
    } else {
      settled.saved.push({ log, changed: !holds(log, entered) });
    }
  }
  return settled;
}

/**
 * The logs that can carry out `plan`: the one that does, and the unplanned ones of the same sport
 * and session type. By date, so a move leaves them in their places.
 */
export function logsFor(plan: ListedPlan, logged: readonly ListedLog[]): ListedLog[] {
  return logged
    .filter((log) =>
      log.plannedSessionId === undefined ? sameKind(log, plan) : log.plannedSessionId === plan.id,
    )
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** What a layer draws of entries that are not saved. */
export type Unsaved = { minutes: number; effort: number };

/** Ten hours, or the plan. A slip of the keyboard must not flatten the rest of the week while it is typed. */
const TALLEST_DRAFT = 600;

export function drawnMinutes(text: string, planned = 0): number {
  const minutes = Number(text);
  const tallest = Math.max(planned, TALLEST_DRAFT);
  return Number.isInteger(minutes) && minutes > 0 ? Math.min(minutes, tallest) : 0;
}

/**
 * Undefined while the card holds only what it started with. The card of another attempt was asked
 * for, so it is drawn from the start.
 */
export function unsavedIn(
  draft: LogDraft | undefined,
  plan: ListedPlan,
  attempt = false,
): Unsaved | undefined {
  if (draft === undefined) return undefined;
  const start = emptyDraft(plan);
  const fields = Object.keys(start) as (keyof LogDraft)[];
  if (!attempt && fields.every((field) => draft[field] === start[field])) return undefined;
  return { minutes: drawnMinutes(draft.minutes, plan.minutes), effort: Number(draft.effort) };
}

/** What the New session form holds. Every value is the text of its field. */
export type NewSession = {
  date: string;
  minutes: string;
  sport: string;
  sportName: string;
  sessionType: string;
  tier: string;
};

export function emptySession(date: string): NewSession {
  return { date, minutes: "", sport: "", sportName: "", sessionType: "", tier: "" };
}
