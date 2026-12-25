import {
  drawnMinutes,
  type NewSession,
  type SessionField,
  type SessionKind,
  type Unsaved,
} from "./ground";
import type { ListedLog, ListedPlan, WeekEntry } from "./week-record";

/** One half of a session on the Edit form: what is stored, and what the form holds instead. */
export type Half =
  | { kind: "plan"; was: ListedPlan; draft: NewSession }
  | { kind: "log"; was: ListedLog; draft: NewSession };

/** The Edit form. A planned session with a log has two halves, and the switch picks one. */
export type Editing = {
  half: Half;
  other: Half | undefined;
  /** Whether the form asks before it deletes the half that shows. */
  asking: boolean;
  /** Whether the record can hold something else than the week on the screen. */
  stale: boolean;
};

const unanswered = { tier: "", effort: "", breathing: "", legs: "", upperBody: "" };

/** The fields of the New session form, filled with what a planned session holds. */
export function filledPlan({ id, date, minutes, tier, ...name }: ListedPlan): NewSession {
  const { sport, sportName = "", sessionType } = name;
  const kind = { kind: "plan", settled: true } as const;
  return {
    ...unanswered,
    ...kind,
    id,
    date,
    minutes: `${minutes}`,
    sport,
    sportName,
    sessionType,
    tier,
  };
}

export function filledLog({ id, date, minutes, effort, ratings, ...name }: ListedLog): NewSession {
  const { sport, sportName = "", sessionType } = name;
  const { breathing = "", legs = "", upperBody = "" } = ratings;
  return {
    ...unanswered,
    id,
    kind: "log",
    settled: true,
    date,
    minutes: `${minutes}`,
    sport,
    sportName,
    sessionType,
    effort: `${effort}`,
    breathing: `${breathing}`,
    legs: `${legs}`,
    upperBody: `${upperBody}`,
  };
}

const filled = (half: Half) => (half.kind === "plan" ? filledPlan(half.was) : filledLog(half.was));

/** Opens a session on the form. A mistake is mostly in what was logged, so the log comes first. */
export function editingOf(entry: WeekEntry): Editing {
  const log: Half | undefined = entry.log && {
    kind: "log",
    was: entry.log,
    draft: filledLog(entry.log),
  };
  const plan: Half | undefined =
    entry.kind === "plan"
      ? { kind: "plan", was: entry.plan, draft: filledPlan(entry.plan) }
      : undefined;
  const half = log ?? plan;
  if (half === undefined) throw new Error("a session has a planned or a logged half");
  return { half, other: log && plan, asking: false, stale: false };
}

const fieldsOf = (draft: NewSession) => Object.keys(draft) as (keyof NewSession)[];

/** A sport and the name of another sport are one answer. */
const partner: Partial<Record<keyof NewSession, keyof NewSession>> = {
  sport: "sportName",
  sportName: "sport",
};

export function isChanged(half: Half): boolean {
  const start = filled(half);
  return fieldsOf(start).some((field) => half.draft[field] !== start[field]);
}

export function enterField(editing: Editing, field: SessionField, value: string): Editing {
  const { half } = editing;
  return { ...editing, half: { ...half, draft: { ...half.draft, [field]: value } } };
}

/** Shows the other half. Both keep what was entered. */
export function switchTo(editing: Editing, kind: SessionKind): Editing {
  const { half, other } = editing;
  return other?.kind === kind ? { ...editing, half: other, other: half } : editing;
}

/** Puts a half on what is stored now. What was entered stays, and the other fields follow. */
export function rebased(half: Half, stored: ListedPlan | ListedLog): Half {
  const before = filled(half);
  const next: Half =
    "tier" in stored
      ? { kind: "plan", was: stored, draft: filledPlan(stored) }
      : { kind: "log", was: stored, draft: filledLog(stored) };
  const isEntered = (field: keyof NewSession) => half.draft[field] !== before[field];
  const entered = fieldsOf(before).filter((field) => {
    const other = partner[field];
    return isEntered(field) || (other !== undefined && isEntered(other));
  });
  const kept = Object.fromEntries(entered.map((field) => [field, half.draft[field]]));
  return { ...next, draft: { ...next.draft, ...kept } };
}

/** Puts a half on its session in `stored`, if it is there. Another session leaves it as it is. */
export function followed(half: Half, stored: readonly (ListedPlan | ListedLog)[]): Half {
  const session = stored.find(({ id }) => id === half.was.id);
  return session === undefined ? half : rebased(half, session);
}

/** Where the week draws a change that is not saved. */
export type Landing = {
  /** The day that the form names, which joins the ground. */
  day: string;
  /** The id of the entry that is changed. */
  session: string;
  /** Drawn on the layer of the entry, when it stays on its day. */
  unsaved?: Unsaved;
  /** Drawn on another day, where the change moves it. */
  preview?: { draft: NewSession; note?: string };
};

export function landingOf({ half, other }: Editing): Landing {
  const plan = half.kind === "plan" ? half : other?.kind === "plan" ? other : undefined;
  const entry = (plan ?? half).was;
  const at = { day: half.draft.date, session: entry.id };
  const drawn = [half, other].find((one) => one !== undefined && isChanged(one));
  if (drawn === undefined) return at;
  const { kind, draft, was } = drawn;
  // A log on a planned session of the week stays with it, whatever its date.
  if (draft.date === entry.date || (kind === "log" && plan !== undefined)) {
    const minutes = drawnMinutes(draft.minutes, was.minutes);
    return { ...at, unsaved: { minutes, effort: Number(draft.effort), of: kind } };
  }
  const elsewhere = kind === "log" && was.plannedSessionId !== undefined;
  return {
    ...at,
    preview: { draft, ...(elsewhere && { note: "plan not shown this week" }) },
  };
}
