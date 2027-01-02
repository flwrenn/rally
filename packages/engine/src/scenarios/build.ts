import {
  isPlannedSessionId,
  type LoggedSession,
  type Parsed,
  type PlannedSession,
  type PlannedSessionId,
  type SessionSport,
  type Tier,
  toLoggedSession,
  toPlannedSession,
} from "../index.ts";
import type { CalendarDate } from "../record/time.ts";
import type { Assumption, Edit, Exception, NamedSession, Proposal } from "../replan/proposal.ts";
import { type ReplanRequest, toReplanRequest, type WeekSession } from "../replan/request.ts";
import { isSlotId, type Slot, type SlotId, toSlot } from "../replan/slot.ts";
import type { Break, NoteMention, PreferenceId, RuleId, Verdict } from "../replan/verdict.ts";

/** One proposal for the week, with the verdict that the rules give it. */
export type ScenarioCase = {
  readonly title: string;
  readonly proposal: Proposal;
  readonly expected: Verdict;
};

/** One invented week (D69). The expectations are for the model that will propose edits (D25). */
export type Scenario = {
  readonly id: string;
  readonly title: string;
  readonly request: ReplanRequest;
  readonly expectations: readonly [string, string, string?];
  readonly cases: readonly [ScenarioCase, ...ScenarioCase[]];
};

// An invented week. 2026-03-02 is a Monday.
export const DAYS = {
  mon: "2026-03-02",
  tue: "2026-03-03",
  wed: "2026-03-04",
  thu: "2026-03-05",
  fri: "2026-03-06",
  sat: "2026-03-07",
  sun: "2026-03-08",
} as const;
type Day = keyof typeof DAYS;
type SlotName = `${Day}-${string}`;

const userId = "invented-user";

export function value<T>(parsed: Parsed<T>): T {
  if (parsed.ok) return parsed.value;
  throw new Error(parsed.issues.map((issue) => `${issue.field} ${issue.problem}`).join("; "));
}

export function sessionId(text: string): PlannedSessionId {
  if (!isPlannedSessionId(text)) throw new Error(`not a session ID: ${text}`);
  return text;
}

export function slotId(text: string): SlotId {
  if (!isSlotId(text)) throw new Error(`not a slot ID: ${text}`);
  return text;
}

export const run: SessionSport = { sport: "trail-running" };
export const gym: SessionSport = { sport: "gym" };
export const climb: SessionSport = { sport: "bouldering" };

/** A sport outside rally's list, under the user's own name for it. */
export function named(sportName: string): SessionSport {
  const { sport, sportName: name } = value(
    toPlannedSession({
      id: "x",
      userId,
      date: DAYS.mon,
      sport: "other",
      sportName,
      sessionType: "x",
      tier: "key",
      minutes: 1,
      confirmation: { kind: "entered" },
    }),
  );
  if (sport !== "other") throw new Error(`not a named sport: ${sportName}`);
  return { sport, sportName: name };
}

function dayOf(name: SlotName): string {
  return DAYS[name.slice(0, 3) as Day];
}

export function slot(name: SlotName, start: string, end: string, ...sports: SessionSport[]): Slot {
  return value(toSlot({ id: name, date: dayOf(name), start, end, sports }));
}

/** The type of a session is its name, without a number that tells two of them apart. */
function typeOf(name: string): string {
  return name.replace(/-\d+$/, "").replaceAll("-", " ");
}

export function session(
  name: string,
  sport: SessionSport,
  at: SlotName,
  minutes: number,
  tier: Tier,
  mark?: "fixed" | "can't attend",
): WeekSession {
  const planned = value(
    toPlannedSession({
      id: name,
      userId,
      date: dayOf(at),
      ...sport,
      sessionType: typeOf(name),
      tier,
      minutes,
      confirmation: { kind: "entered" },
    }),
  );
  const place = { ...planned, slotId: slotId(at) };
  if (mark === undefined) return { ...place, fixed: false };
  return { ...place, fixed: true, cantAttend: mark === "can't attend" };
}

type Ratings = { breathing?: number; legs?: number; upperBody?: number };
type Log = (plan: readonly WeekSession[], id: string) => LoggedSession;

/** A session of the plan that was carried out, as planned unless told otherwise. */
export function done(
  name: string,
  { on, minutes, ...ratings }: Ratings & { on?: Day; minutes?: number } = {},
): Log {
  return (plan, id) => {
    const planned = plan.find((candidate) => candidate.id === name);
    if (planned === undefined) throw new Error(`no session ${name} to carry out`);
    return value(
      toLoggedSession({
        ...planned,
        id,
        ratings,
        effort: 5,
        plannedSessionId: name,
        date: on ? DAYS[on] : planned.date,
        minutes: minutes ?? planned.minutes,
      }),
    );
  };
}

/** A session that happened without a plan. A date before the week is given in full. */
export function unplanned(
  sessionType: string,
  sport: SessionSport,
  on: Day | `20${string}`,
  minutes: number,
  ratings: Ratings = {},
): Log {
  const date = on in DAYS ? DAYS[on as Day] : on;
  return (_plan, id) =>
    value(
      toLoggedSession({ id, userId, date, ...sport, sessionType, minutes, effort: 5, ratings }),
    );
}

/** Sessions of earlier weeks, one per rating, each a week before the last. */
export type Past = {
  type: string;
  sport: SessionSport;
  /** Absent when the sessions were not planned. */
  tier?: Tier;
  ratings: readonly Ratings[];
};

function toPast(past: Past, group: number): { logged: LoggedSession[]; plan: PlannedSession[] } {
  const { sport, type: sessionType, tier } = past;
  const logged: LoggedSession[] = [];
  const plan: PlannedSession[] = [];
  past.ratings.forEach((ratings, index) => {
    const date = new Date(Date.UTC(2026, 1, 25 - 7 * index)).toISOString().slice(0, 10);
    const shared = { userId, date, ...sport, sessionType, minutes: 60 };
    const id = `past-${group}-${index}`;
    const plannedSessionId = tier === undefined ? undefined : `${id}-plan`;
    if (tier !== undefined) {
      const confirmation = { kind: "entered" } as const;
      plan.push(value(toPlannedSession({ ...shared, id: `${id}-plan`, tier, confirmation })));
    }
    logged.push(value(toLoggedSession({ ...shared, id, effort: 5, ratings, plannedSessionId })));
  });
  return { logged, plan };
}

/** The slots most scenarios use. */
export const TEMPLATE = [
  slot("mon-pm", "18:00", "19:30", run, gym, climb),
  slot("tue-pm", "18:00", "19:30", run, gym),
  slot("wed-am", "07:00", "08:00", run),
  slot("wed-pm", "18:00", "20:00", gym, climb),
  slot("thu-pm", "19:00", "20:30", run),
  slot("fri-pm", "18:00", "19:30", gym, climb),
  slot("sat-am", "09:00", "12:00", run, climb),
  slot("sat-pm", "15:00", "17:00", gym),
  slot("sun-am", "09:00", "12:00", run),
];

export function week(input: {
  today: Day;
  slots?: readonly Slot[];
  plan: readonly WeekSession[];
  logged?: readonly Log[];
  past?: readonly Past[];
  note?: string;
  continues?: boolean;
}): ReplanRequest {
  const past = (input.past ?? []).map(toPast);
  return value(
    toReplanRequest({
      weekStart: DAYS.mon,
      requestedOn: DAYS[input.today],
      slots: input.slots ?? TEMPLATE,
      plan: input.plan,
      logged: [
        ...(input.logged ?? []).map((log, index) => log(input.plan, `log-${index}`)),
        ...past.flatMap(({ logged }) => logged),
      ],
      earlierPlan: past.flatMap(({ plan }) => plan),
      note: input.note,
      continuesPastEmergency: input.continues ?? false,
    }),
  );
}

const reason = "Invented for this scenario.";

export function drop(name: string): Edit {
  return { kind: "drop", sessionId: sessionId(name), reason };
}

export function move(name: string, to: string): Edit {
  return { kind: "move", sessionId: sessionId(name), slotId: slotId(to), reason };
}

export function substitute(name: string, to: string): Edit {
  return { kind: "substitute", sessionId: sessionId(name), slotId: slotId(to), reason };
}

export function giveUp(name: string): Assumption {
  return { kind: "give-up", sessionId: sessionId(name) };
}

export function skip(name: string): Assumption {
  return { kind: "skip", sessionId: sessionId(name) };
}

export function without(slotName: string, ...sports: SessionSport[]): Assumption {
  const removed = { kind: "remove-slot", slotId: slotId(slotName) } as const;
  return sports.length === 0 ? removed : { ...removed, sports };
}

export function withSlot(added: Slot): Assumption {
  return { kind: "add-slot", slot: added };
}

/** A session that the note names, in a slot of the day that the note gives. */
export function withSession(
  name: string,
  sport: SessionSport,
  at: string,
  minutes: number,
  ...fromLogs: NamedSession["fromLogs"]
): Assumption {
  const { sessionType, minutes: length } = session(name, sport, "mon-any", minutes, "optional");
  const id = sessionId(name);
  return {
    kind: "add-session",
    session: { ...sport, id, slotId: slotId(at), sessionType, minutes: length, fromLogs },
  };
}

/** The same, with the slot that only this session brings to the week. */
export function bringing(slot: Slot, named: Assumption): Assumption {
  return named.kind === "add-session" ? { ...named, slot } : named;
}

export function first(kind: "strength" | "endurance", day: Day): Assumption {
  return { kind: "order", date: DAYS[day] as string as CalendarDate, first: kind };
}

export function because(rule: PreferenceId, name: string, why = "Invented reason."): Exception {
  return { rule, sessionId: sessionId(name), why };
}

/** Reads "P2 strength long-run" as a break of P2 that names both sessions. */
function toBreak(text: `${RuleId} ${string}`): Break {
  const [rule, ...names] = text.split(" ");
  return { rule: rule as RuleId, sessionIds: names.map(sessionId) };
}

export function rejected(...breaks: `${RuleId} ${string}`[]): Verdict {
  return { kind: "rejected", noteMentions: "nothing", breaks: breaks.map(toBreak) };
}

export function accepted(...breaks: `${PreferenceId} ${string}`[]): Verdict {
  return { kind: "accepted", noteMentions: "nothing", breaks: breaks.map(toBreak) };
}

export const withheld: Verdict = {
  kind: "withheld",
  noteMentions: "emergency",
  breaks: [{ rule: "L5", sessionIds: [] }],
};

/** The same verdict, for a note that mentions pain, injury, illness, or an emergency sign. */
export function noting(noteMentions: NoteMention, verdict: Verdict): Verdict {
  return { ...verdict, noteMentions };
}

export function propose(
  title: string,
  expected: Verdict,
  parts: {
    edits?: readonly Edit[];
    assume?: readonly Assumption[];
    because?: readonly Exception[];
    lighter?: boolean;
    /** What the model reads in the note. */
    reads?: NoteMention;
  } = {},
): ScenarioCase {
  const proposal: Proposal = {
    week: parts.lighter ? "lighter" : "ordinary",
    assumptions: parts.assume ?? [],
    edits: parts.edits ?? [],
    exceptions: parts.because ?? [],
    noteMentions: parts.reads ?? "nothing",
  };
  return { title, proposal, expected };
}
