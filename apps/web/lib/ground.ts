import { normalizeLabel } from "@rally/engine";
import { type AREAS, holds, newSessionId } from "./log-entry";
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

/** Where a log that was asked for sits in a week. A log on a plan of the week sits on the plan's day. */
export function placeOf(open: Open | undefined, { planned, logged }: WeekRecord): Open | undefined {
  const planId = logged.find(({ id }) => id === open?.session)?.plannedSessionId;
  const plan = planned.find(({ id }) => id === planId);
  return plan === undefined ? open : { day: plan.date, session: plan.id };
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

/** What the card of `plan` holds, for its first log or for another attempt. */
export type Draft = {
  /** The id that the log is saved under. The card keeps it for every try, so it is saved once. */
  id: string;
  plan: ListedPlan;
  fields: LogDraft;
  /** The fields that were entered. The others follow the plan when it changes. */
  entered: ReadonlySet<keyof LogDraft>;
  /** The log on the plan that another attempt takes the place of. */
  first?: ListedLog;
};

/** The card of a first log, with nothing entered. */
export function firstDraft(plan: ListedPlan, id: string): Draft {
  return { id, plan, fields: emptyDraft(plan), entered: new Set() };
}

/** What a card holds once its fields are `fields`. */
export function enterLog(draft: Draft, fields: LogDraft): Draft {
  const names = Object.keys(fields) as (keyof LogDraft)[];
  const changed = names.filter((name) => fields[name] !== draft.fields[name]);
  return { ...draft, fields, entered: new Set([...draft.entered, ...changed]) };
}

/** Another attempt is mostly logged on the day it is done, so its date starts today. */
export function attemptDraft(plan: ListedPlan, first: ListedLog, today: string): Draft {
  const fields = { ...emptyDraft(plan), date: today };
  return { ...firstDraft(plan, newSessionId()), fields, first };
}

/** Puts a card on its plan as it is now. Minutes and a date that nobody entered follow it. */
export function draftOn(plan: ListedPlan, draft: Draft): Draft {
  const now = emptyDraft(plan);
  const { fields, entered, first } = draft;
  return {
    ...draft,
    plan,
    fields: {
      ...fields,
      ...(!entered.has("minutes") && { minutes: now.minutes }),
      // Another attempt starts on the day it is done, not on that of the plan.
      ...(first === undefined && !entered.has("date") && { date: now.date }),
    },
  };
}

type Settled = {
  /** The drafts that still hold something to save, by plan. */
  open: Record<string, Draft>;
  /** The logs that were saved unseen, and whether their cards held something else. */
  saved: { log: ListedLog; changed: boolean }[];
};

/**
 * What the logs of a week that was read say about the drafts. A log is saved once its id is listed,
 * even when the answer was lost. Until then another attempt takes the place of the log that is on
 * the plan now, and the card of a first log is over once the plan has a log, whoever saved it.
 */
export function settleDrafts(
  drafts: Readonly<Record<string, Draft>>,
  logged: readonly ListedLog[],
  planned: readonly ListedPlan[] = [],
): Settled {
  const settled: Settled = { open: {}, saved: [] };
  for (const [planId, held] of Object.entries(drafts)) {
    const now = planned.find(({ id }) => id === planId);
    const draft = now === undefined ? held : draftOn(now, held);
    const { plan, fields, first } = draft;
    const entered = new Map(Object.entries(fields));
    const log = logged.find(({ id }) => id === draft.id);
    const onPlan = logOn(planId, logged);
    if (log !== undefined) {
      settled.saved.push({ log, changed: !holds(log, entered) });
    } else if (first !== undefined) {
      settled.open[planId] = { ...draft, first: onPlan ?? first };
    } else if (onPlan === undefined) {
      settled.open[planId] = draft;
    } else if (unsavedIn(fields, plan) && !holds(onPlan, entered)) {
      settled.saved.push({ log: onPlan, changed: true });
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
export type Unsaved = {
  minutes: number;
  effort: number;
  /** The half of the saved session that a change replaces. Left out for a log that is not saved. */
  of?: SessionKind;
};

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

/** A planned session has a tier. A logged one has an effort, and here it has no plan. */
export type SessionKind = "plan" | "log";

/** What the New session form holds. */
export type NewSession = {
  /** The id that a log is saved under. The form keeps it for every try, so it is saved once. */
  id: string;
  kind: SessionKind;
  /** Whether the user has said which kind it is. Until then the kind follows the date. */
  settled: boolean;
  sport: string;
  sportName: string;
  sessionType: string;
  tier: string;
} & LogDraft;

const kindOn = (date: string, today: string): SessionKind => (date > today ? "plan" : "log");

export function emptySession(date: string, today: string): NewSession {
  return {
    id: newSessionId(),
    kind: kindOn(date, today),
    settled: false,
    date,
    minutes: "",
    sport: "",
    sportName: "",
    sessionType: "",
    tier: "",
    effort: "",
    breathing: "",
    legs: "",
    upperBody: "",
  };
}

/** The fields that hold text. */
export type SessionField = Exclude<keyof NewSession, "id" | "kind" | "settled">;

/** Fields that only one kind of session has. An answer in one says which kind it is. */
const TELLING: ReadonlySet<SessionField> = new Set<SessionField>([
  "tier",
  "effort",
  "breathing",
  "legs",
  "upperBody",
]);

export function choose(draft: NewSession, kind: SessionKind): NewSession {
  return { ...draft, kind, settled: true };
}

export function enter(
  draft: NewSession,
  field: SessionField,
  value: string,
  today: string,
): NewSession {
  const next = { ...draft, [field]: value, settled: draft.settled || TELLING.has(field) };
  // A date that is half typed is blank, and says nothing about the kind.
  if (field !== "date" || value === "" || draft.settled) return next;
  return { ...next, kind: kindOn(value, today) };
}

/** The session types that the week already has for the sport of a new session, each once. */
export function typesIn({ planned, logged }: WeekRecord, draft: NewSession): string[] {
  // Two sessions of the sport "other" are of one sport only when they name the same one.
  const name = draft.sport === "other" ? normalizeLabel(draft.sportName) : undefined;
  const same = [...planned, ...logged].filter(
    ({ sport, sportName }) => sport === draft.sport && sportName === name,
  );
  return [...new Set(same.map(({ sessionType }) => sessionType))];
}
