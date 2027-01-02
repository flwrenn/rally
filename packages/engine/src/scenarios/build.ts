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
import {
  type BlockedTime,
  isTimeOfDay,
  type Place,
  type TimeSpan,
  toBlockedTime,
} from "../replan/blocked-time.ts";
import type {
  AddedSession,
  Assumption,
  Edit,
  Exception,
  Idea,
  Proposal,
} from "../replan/proposal.ts";
import { type ReplanRequest, toReplanRequest, type WeekSession } from "../replan/request.ts";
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

// An invented week, with the Sunday before it and the days after it. 2026-03-02 is a Monday.
export const DAYS = {
  "last-sun": "2026-03-01",
  mon: "2026-03-02",
  tue: "2026-03-03",
  wed: "2026-03-04",
  thu: "2026-03-05",
  fri: "2026-03-06",
  sat: "2026-03-07",
  sun: "2026-03-08",
  "next-mon": "2026-03-09",
  "next-tue": "2026-03-10",
} as const;
export type Day = keyof typeof DAYS;
/** A day, or a day and a start time, such as "sat" or "sat 09:00". */
export type At = Day | `${Day} ${string}`;

const userId = "invented-user";

export function value<T>(parsed: Parsed<T>): T {
  if (parsed.ok) return parsed.value;
  throw new Error(parsed.issues.map((issue) => `${issue.field} ${issue.problem}`).join("; "));
}

export function sessionId(text: string): PlannedSessionId {
  if (!isPlannedSessionId(text)) throw new Error(`not a session ID: ${text}`);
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

/** Reads "sat" or "sat 09:00". */
export function placeOf(at: At): Place {
  const [day, start] = at.split(" ");
  const date = DAYS[day as Day] as string as CalendarDate;
  if (start === undefined) return { date };
  if (!isTimeOfDay(start)) throw new Error(`not a time: ${start}`);
  return { date, start };
}

/** Reads "sat 09:00-12:00", or "sat" for the whole day. It counts for the given sports, or for all. */
export function blocked(at: string, ...sports: SessionSport[]): BlockedTime {
  const [day, hours = "00:00-24:00"] = at.split(" ");
  const [start = "", end = ""] = hours.split("-");
  const span = { date: DAYS[day as Day], start, end };
  return value(toBlockedTime(sports.length === 0 ? span : { ...span, sports }));
}

/** The type of a session is its name, without a number that tells two of them apart. */
function typeOf(name: string): string {
  return name.replace(/-\d+$/, "").replaceAll("-", " ");
}

export function session(
  name: string,
  sport: SessionSport,
  at: At,
  minutes: number,
  tier: Tier,
  mark?: "fixed" | "can't attend",
): WeekSession {
  const planned = value(
    toPlannedSession({
      id: name,
      userId,
      date: placeOf(at).date,
      ...sport,
      sessionType: typeOf(name),
      tier,
      minutes,
      confirmation: { kind: "entered" },
    }),
  );
  const placed = { ...planned, ...placeOf(at), inBlockedTime: false };
  if (mark === undefined) return { ...placed, fixed: false };
  return { ...placed, fixed: true, cantAttend: mark === "can't attend" };
}

/** The same session, which the user planned in hours that were blocked then (D92). */
export function inBlockedTime(planned: WeekSession): WeekSession {
  return { ...planned, inBlockedTime: true };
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

const WEEK = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export const NIGHTS = WEEK.flatMap((day) => [
  blocked(`${day} 00:00-06:00`),
  blocked(`${day} 22:00-24:00`),
]);
/** Nights, and work from Monday to Friday. A workday is open from 06:00 to 09:00 and from 18:00 to 22:00. */
export const USUAL = [...NIGHTS, ...WEEK.slice(0, 5).map((day) => blocked(`${day} 09:00-18:00`))];

export function week(input: {
  today: Day;
  /** The time of the request. Nothing of today has passed, unless told otherwise. */
  at?: string;
  /** The usual nights and work, unless told otherwise. */
  blocked?: readonly BlockedTime[];
  plan: readonly WeekSession[];
  logged?: readonly Log[];
  past?: readonly Past[];
  next?: readonly WeekSession[];
  note?: string;
  continues?: boolean;
}): ReplanRequest {
  const past = (input.past ?? []).map(toPast);
  return value(
    toReplanRequest({
      weekStart: DAYS.mon,
      requestedOn: DAYS[input.today],
      requestedAt: input.at ?? "00:00",
      blocked: input.blocked ?? USUAL,
      plan: input.plan,
      logged: [
        ...(input.logged ?? []).map((log, index) => log(input.plan, `log-${index}`)),
        ...past.flatMap(({ logged }) => logged),
      ],
      earlierPlan: past.flatMap(({ plan }) => plan),
      nextPlan: input.next ?? [],
      note: input.note,
      continuesPastEmergency: input.continues ?? false,
    }),
  );
}

const reason = "Invented for this scenario.";

export function drop(name: string): Edit {
  return { kind: "drop", sessionId: sessionId(name), reason };
}

export function move(name: string, to: At): Edit {
  return { kind: "move", sessionId: sessionId(name), ...placeOf(to), reason };
}

export function substitute(name: string, to: At): Edit {
  return { kind: "substitute", sessionId: sessionId(name), ...placeOf(to), reason };
}

export function giveUp(name: string): Assumption {
  return { kind: "give-up", sessionId: sessionId(name) };
}

export function skip(name: string): Assumption {
  return { kind: "skip", sessionId: sessionId(name) };
}

export function cannotAttend(name: string): Assumption {
  return { kind: "cannot-attend", sessionId: sessionId(name) };
}

export function put(name: string, on: At): Assumption {
  return { kind: "put", sessionId: sessionId(name), ...placeOf(on) };
}

export function block(at: string, ...sports: SessionSport[]): Assumption {
  return { kind: "block", ...(blocked(at, ...sports) satisfies TimeSpan) };
}

export function open(at: string, ...sports: SessionSport[]): Assumption {
  return { kind: "open", ...(blocked(at, ...sports) satisfies TimeSpan) };
}

/** A session that the note adds on a day. */
export function add(
  name: string,
  sport: SessionSport,
  at: At,
  minutes: number,
  { fromLogs = [], isExtra = false }: Partial<Pick<AddedSession, "fromLogs" | "isExtra">> = {},
): Assumption {
  const { id, sessionType, minutes: length } = session(name, sport, at, minutes, "optional");
  const added = { ...sport, ...placeOf(at), id, sessionType, minutes: length, fromLogs, isExtra };
  return { kind: "add-session", session: added };
}

export function first(kind: "strength" | "endurance", day: Day): Assumption {
  return { kind: "order", date: DAYS[day] as string as CalendarDate, first: kind };
}

/** Reads "P2 strength long-run" as a reason for the break of P2 that names both sessions. */
export function because(text: `${PreferenceId} ${string}`, why = "Invented reason."): Exception {
  const [rule, ...names] = text.split(" ");
  return { rule: rule as PreferenceId, sessionIds: names.map(sessionId), why };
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
    /** Keeps everything, unless told otherwise. */
    idea?: Idea;
    /** What the model reads in the note. */
    reads?: NoteMention;
  } = {},
): ScenarioCase {
  const proposal: Proposal = {
    idea: parts.idea ?? "keep-everything",
    assumptions: parts.assume ?? [],
    edits: parts.edits ?? [],
    exceptions: parts.because ?? [],
    noteMentions: parts.reads ?? "nothing",
  };
  return { title, proposal, expected };
}
