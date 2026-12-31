import { normalizeLabel } from "@rally/engine";
import {
  drawnMinutes,
  type NewSession,
  type SessionField,
  type SessionKind,
  type Unsaved,
} from "./ground";
import {
  type ListedLog,
  type ListedPlan,
  logOn,
  type WeekEntry,
  type WeekRecord,
} from "./week-record";

/** One half of a session on the Edit form: what is stored, and what the form holds instead. */
export type Half = {
  draft: NewSession;
  /** The fields that were entered, also when they hold the stored value again. */
  entered: ReadonlySet<SessionField>;
} & ({ kind: "plan"; was: ListedPlan } | { kind: "log"; was: ListedLog });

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

/** A half as it is stored, with nothing entered. */
export function storedHalf(session: ListedPlan | ListedLog): Half {
  const entered = new Set<SessionField>();
  return "tier" in session
    ? { kind: "plan", was: session, draft: filledPlan(session), entered }
    : { kind: "log", was: session, draft: filledLog(session), entered };
}

/** Opens a session on the form. A mistake is mostly in what was logged, so the log comes first. */
export function editingOf(entry: WeekEntry): Editing {
  const log = entry.log && storedHalf(entry.log);
  const plan = entry.kind === "plan" ? storedHalf(entry.plan) : undefined;
  const half = log ?? plan;
  if (half === undefined) throw new Error("a session has a planned or a logged half");
  return { half, other: log && plan, asking: false, stale: false };
}

/** The entries as the record would keep them. A name that is left from another sport is dropped. */
function meantBy({ sport, sportName, sessionType, ...rest }: NewSession) {
  return {
    ...rest,
    sport,
    sportName: sport === "other" ? normalizeLabel(sportName) : "",
    sessionType: normalizeLabel(sessionType),
  };
}

export function isChanged({ was, draft }: Half): boolean {
  const start = Object.entries(meantBy(storedHalf(was).draft));
  const now = new Map<string, unknown>(Object.entries(meantBy(draft)));
  return start.some(([field, value]) => now.get(field) !== value);
}

export function enterField(editing: Editing, field: SessionField, value: string): Editing {
  const { half } = editing;
  const entered = new Set(half.entered).add(field);
  // A sport and the name of another sport are one answer.
  if (field === "sport" || field === "sportName") entered.add("sport").add("sportName");
  const draft = { ...half.draft, [field]: value };
  return { ...editing, half: { ...half, draft, entered } };
}

/** Shows the other half. Both keep what was entered. */
export function switchTo(editing: Editing, kind: SessionKind): Editing {
  const { half, other } = editing;
  return other?.kind === kind ? { ...editing, half: other, other: half } : editing;
}

/** Puts a half on what is stored now. What was entered stays, and the other fields follow. */
export function rebased({ draft, entered }: Half, stored: ListedPlan | ListedLog): Half {
  const next = storedHalf(stored);
  const kept = Object.fromEntries([...entered].map((field) => [field, draft[field]]));
  return { ...next, draft: { ...next.draft, ...kept }, entered };
}

/** The session of a half in `stored`. A log and a planned session can have the same id. */
function storedOf({ kind, was }: Half, stored: readonly (ListedPlan | ListedLog)[]) {
  return stored.find((one) => one.id === was.id && "tier" in one === (kind === "plan"));
}

/** Puts a half on its session in `stored`, if it is there. Another session leaves it as it is. */
export function followed(half: Half, stored: readonly (ListedPlan | ListedLog)[]): Half {
  const session = storedOf(half, stored);
  return session === undefined ? half : rebased(half, session);
}

/**
 * The form after another client changed its session. The half that shows follows the week, and so
 * does the other one while it holds entries. Otherwise it is the one that belongs to it now.
 */
export function refreshed(editing: Editing, { planned, logged }: WeekRecord): Editing {
  const week = [...planned, ...logged];
  const half = followed(editing.half, week);
  const other = editing.other && followed(editing.other, week);
  // Another week can be on the screen, which says nothing about this session.
  const isListed = storedOf(half, week) !== undefined;
  if (!isListed || (other !== undefined && isChanged(other))) return { ...editing, half, other };
  const partner =
    half.kind === "plan"
      ? logOn(half.was.id, logged)
      : planned.find(({ id }) => id === half.was.plannedSessionId);
  // The same one keeps what was entered, also when the record holds those values now.
  const isSame = partner !== undefined && partner.id === other?.was.id;
  return { ...editing, half, other: isSame ? other : partner && storedHalf(partner) };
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

/** The week on the screen, which can be another one than that of the session. */
type Shown = { days: readonly string[]; planned: readonly ListedPlan[] };

export function landingOf({ half, other }: Editing, { days, planned }: Shown): Landing {
  const drawn = [half, other].find((one) => one !== undefined && isChanged(one));
  const { kind, draft, was } = drawn ?? half;
  // Another client can have taken the log off the plan of the form, or put it on another one.
  const isOwn = ({ id }: ListedPlan) => kind === "log" && id === was.plannedSessionId;
  const own = [half, other].find((one) => one?.kind === "plan" && isOwn(one.was))?.was;
  const plan = own ?? (days.includes(draft.date) ? planned.find(isOwn) : undefined);
  const entry = plan ?? was;
  const at = { day: half.draft.date, session: entry.id };
  if (drawn === undefined) return at;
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
