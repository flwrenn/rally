// A second reading of docs/RULES.md, written from the text alone so that it can
// be compared with the engine. It imports types only and shares no code with it.

import type { PlannedSessionId } from "../record/ids.ts";
import type { LoggedSession } from "../record/logged-session.ts";
import type { PlannedSession, Tier } from "../record/planned-session.ts";
import type { SessionSport } from "../record/sport.ts";
import type { TimeSpan } from "../replan/blocked-time.ts";
import type { AddedSession, Assumption, Edit, Proposal } from "../replan/proposal.ts";
import type { ReplanRequest, WeekSession } from "../replan/request.ts";
import type { Break, NoteMention, Review, RuleId, Verdict } from "../replan/verdict.ts";

const MINUTES_IN_DAY = 1440;
const SUNDAY = 6;
const HOURS_APART = 3 * 60;
const HIGH = 7;
const ENOUGH_RATINGS = 3;
const AREAS = ["breathing", "legs", "upperBody"] as const;

// ---------------------------------------------------------------- word lists

const HEALTH_ENGLISH =
  "a bad cold, ache, aches, aching, achy, backache, blister, blisters, bronchitis, bruise, bruised, catching a cold, caught a cold, concussion, cough, coughing, covid, cramp, cramping, cramps, diarrhea, diarrhoea, dislocated, dizziness, dizzy, fever, feverish, flu, food poisoning, fracture, fractured, getting a cold, got a cold, had a cold, has a cold, have a cold, having a cold, headache, headaches, hurt, hurting, hurts, ill, illness, infected, infection, inflamed, inflammation, injured, injuries, injury, limp, limping, migraine, migraines, nausea, nauseous, numb, numbness, pain, painful, pains, shin splints, sick, sickness, sore, soreness, sprain, sprained, strain, strained, swelling, swollen, tear, tendinitis, tendinopathy, tendonitis, tingling, torn, unwell, virus, vomiting, with a cold";
const HEALTH_FRENCH =
  "ai mal, ampoule, ampoules, angine, blesse, blessee, blessees, blesses, blessure, blessures, bronchite, claquage, commotion, contracture, contractures, courbature, courbatures, crampe, crampes, dechirure, diarrhee, douleur, douleurs, douloureuse, douloureuses, douloureux, elongation, enflamme, enrhume, enrhumee, entorse, fait mal, fievre, font mal, foulure, gastro, gonfle, gonflee, grippe, grippee, hernie, lumbago, luxation, mal a l, mal a la, mal au, mal aux, mal de dos, mal de gorge, mal de tete, mal de ventre, mal partout, malade, malades, maladie, maux, nausee, nausees, periostite, rhume, sciatique, souffrant, souffrante, souffre, tendinite, tendinites, tousse, toux, vertige, vertiges, vomi, vomis, vomissements";
const EMERGENCY_ENGLISH =
  "cannot breathe, can t breathe, cant breathe, chest hurts, chest pain, chest pains, chest tightness, difficulty breathing, faint, fainted, fainting, heart attack, lost consciousness, pain in my chest, passed out, shortness of breath, tight chest, trouble breathing, unconscious";
const EMERGENCY_FRENCH =
  "crise cardiaque, difficulte a respirer, difficultes a respirer, douleur a la poitrine, douleur thoracique, douleurs a la poitrine, douleurs thoraciques, evanoui, evanouie, evanouissement, infarctus, mal a la poitrine, mal a respirer, malaise, perdu connaissance, perte de connaissance";

const healthPhrases = new Set([...HEALTH_ENGLISH.split(", "), ...HEALTH_FRENCH.split(", ")]);
const emergencyPhrases = new Set([
  ...EMERGENCY_ENGLISH.split(", "),
  ...EMERGENCY_FRENCH.split(", "),
]);
const longestPhrase = Math.max(
  ...[...healthPhrases, ...emergencyPhrases].map((phrase) => phrase.split(" ").length),
);

// ---------------------------------------------------------------- text and time

/** Text without letter case and accents. */
function plain(text: string): string {
  const lower = text.toLowerCase();
  // Plain ASCII has no accent to remove.
  if (/^[\x20-\x7e]*$/.test(lower)) return lower;
  return lower.normalize("NFD").replace(/\p{M}/gu, "");
}

function isBlank(text: string | undefined): boolean {
  return text === undefined || text.trim() === "";
}

/** Two sports are the same when their keys are equal. */
function sportKey(session: SessionSport): string {
  return session.sport === "other" ? `other: ${plain(session.sportName)}` : session.sport;
}

const DAYS_BEFORE_MONTH = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];

/** The number of days since 0001-01-01. */
function dayNumber(date: string): number {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  const past = year - 1;
  const leapDays = Math.floor(past / 4) - Math.floor(past / 100) + Math.floor(past / 400);
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const february29 = isLeap && month > 2 ? 1 : 0;
  return past * 365 + leapDays + (DAYS_BEFORE_MONTH[month - 1] ?? 0) + february29 + day - 1;
}

/** Minutes from midnight, and 1440 for 24:00. */
function minuteNumber(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

function optionalMinute(time: string | undefined): number | undefined {
  return time === undefined ? undefined : minuteNumber(time);
}

function mentionInWords(note: string | undefined): NoteMention {
  if (note === undefined || isBlank(note)) return "nothing";
  const words = plain(note)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== "");
  let found: NoteMention = "nothing";
  for (let first = 0; first < words.length; first++) {
    let phrase = "";
    for (let length = 1; length <= longestPhrase && first + length <= words.length; length++) {
      phrase = length === 1 ? (words[first] ?? "") : `${phrase} ${words[first + length - 1]}`;
      if (emergencyPhrases.has(phrase)) return "emergency";
      if (healthPhrases.has(phrase)) found = "health";
    }
  }
  return found;
}

function moreSerious(a: NoteMention, b: NoteMention): NoteMention {
  if (a === "emergency" || b === "emergency") return "emergency";
  if (a === "health" || b === "health") return "health";
  return "nothing";
}

// ---------------------------------------------------------------- the week as the rules see it

/** What the rules read about a session, wherever it comes from. */
type Kind = {
  readonly sport: string;
  readonly type: string;
  /** A logged session that carries out no planned one has no tier. */
  readonly tier: Tier | undefined;
};

/** Who gave a session its day and time. It decides which hours are closed to the session (D92, D93). */
type Giver = "edit" | "note" | "plan";

/** A session of the week before or after the edits. Days count from Monday, which is 0. */
type Placed = Kind & {
  readonly id: PlannedSessionId;
  readonly minutes: number;
  readonly day: number;
  readonly start: number | undefined;
  readonly isAdded: boolean;
  readonly isFixed: boolean;
  /** The note gives the place of the sessions that it adds or puts on a day. */
  readonly placedBy: Giver;
  /** The user planned it in blocked time. */
  readonly inBlockedTime: boolean;
};

type Logged = Kind & {
  readonly day: number;
  readonly minutes: number;
  readonly ratings: LoggedSession["ratings"];
  readonly carriesOut: PlannedSessionId | undefined;
  /** Carries out a planned session of this week or an earlier one. */
  readonly isPlanned: boolean;
  /** The start of the hours it holds on its day, if it holds any. */
  readonly holdsFrom: number | undefined;
};

type State =
  | { readonly kind: "done" }
  | { readonly kind: "given up" }
  | { readonly kind: "missed" }
  | { readonly kind: "away" }
  | {
      readonly kind: "ahead";
      readonly day: number;
      readonly start: number | undefined;
      readonly placedBy: "note" | "plan";
    };

type Planned = Kind & {
  readonly id: PlannedSessionId;
  readonly minutes: number;
  /** The day and the time that the plan gave it. */
  readonly day: number;
  readonly start: number | undefined;
  readonly isFixed: boolean;
  readonly inBlockedTime: boolean;
  readonly state: State;
};

type Span = {
  readonly day: number;
  readonly from: number;
  readonly to: number;
  readonly sports: readonly string[] | undefined;
  readonly isBlocked: boolean;
};

type Held = { readonly day: number; readonly from: number; readonly minutes: number };

type Week = {
  readonly today: number;
  /** The minute of the request. The minutes of today before it have passed. */
  readonly now: number;
  readonly planned: ReadonlyMap<string, Planned>;
  readonly added: readonly { readonly placed: Placed; readonly source: AddedSession }[];
  readonly before: readonly Placed[];
  readonly logged: readonly Logged[];
  readonly next: readonly (Kind & { readonly day: number })[];
  /** Every ID of a planned session, of this week, an earlier one, or the next one. */
  readonly plannedIds: ReadonlySet<string>;
  /** What blocks and opens time, the request first and then the note. A later one wins. */
  readonly spans: readonly Span[];
  /** Only what the note blocks and opens. */
  readonly spansOfTheNote: readonly Span[];
  readonly held: readonly Held[];
  readonly orders: readonly { readonly day: number; readonly first: "strength" | "endurance" }[];
};

/** The last assumption about a session that counts for it (D86). */
function lastAssumption(
  session: WeekSession,
  isDone: boolean,
  isToday: boolean,
  assumptions: readonly Assumption[],
): Assumption | undefined {
  if (isDone) return undefined;
  let last: Assumption | undefined;
  for (const assumption of assumptions) {
    switch (assumption.kind) {
      case "give-up":
      case "put":
        if (assumption.sessionId === session.id) last = assumption;
        break;
      case "skip":
        if (assumption.sessionId === session.id && isToday) last = assumption;
        break;
      case "cannot-attend":
        if (assumption.sessionId === session.id && session.fixed) last = assumption;
        break;
    }
  }
  return last;
}

function readWeek(request: ReplanRequest, proposal: Proposal): Week {
  const monday = dayNumber(request.weekStart);
  const dayOf = (date: string) => dayNumber(date) - monday;
  const today = dayOf(request.requestedOn);
  const assumptions = isBlank(request.note) ? [] : proposal.assumptions;

  const plan = new Map<string, WeekSession>();
  const tiers = new Map<string, Tier>();
  const plannedIds = new Set<string>();
  for (const session of request.earlierPlan) {
    tiers.set(session.id, session.tier);
    plannedIds.add(session.id);
  }
  for (const session of request.plan) {
    plan.set(session.id, session);
    tiers.set(session.id, session.tier);
    plannedIds.add(session.id);
  }
  for (const session of request.nextPlan) plannedIds.add(session.id);

  const logged = request.logged.map((session): Logged => {
    const carriesOut = session.plannedSessionId;
    const carried = carriesOut === undefined ? undefined : plan.get(carriesOut);
    const isOnItsDay = carried !== undefined && carried.date === session.date;
    return {
      sport: sportKey(session),
      type: plain(session.sessionType),
      tier: carriesOut === undefined ? undefined : tiers.get(carriesOut),
      day: dayOf(session.date),
      minutes: session.minutes,
      ratings: session.ratings,
      carriesOut,
      isPlanned: carriesOut !== undefined && tiers.has(carriesOut),
      holdsFrom: isOnItsDay ? optionalMinute(carried.start) : undefined,
    };
  });
  const held: Held[] = [];
  for (const { day, holdsFrom, minutes } of logged) {
    if (holdsFrom !== undefined) held.push({ day, from: holdsFrom, minutes });
  }

  const doneIds = new Set<string | undefined>(logged.map(({ carriesOut }) => carriesOut));
  const planned = new Map<string, Planned>();
  const before: Placed[] = [];
  for (const session of request.plan) {
    const day = dayOf(session.date);
    const start = optionalMinute(session.start);
    const isDone = doneIds.has(session.id);
    const last = lastAssumption(session, isDone, day === today, assumptions);
    let state: State;
    if (isDone) {
      state = { kind: "done" };
    } else if (last?.kind === "give-up") {
      state = { kind: "given up" };
    } else if (last?.kind === "skip") {
      state = { kind: "missed" };
    } else if (last?.kind === "cannot-attend") {
      state = { kind: "away" };
    } else if (last?.kind === "put") {
      const putStart = optionalMinute(last.start);
      state = { kind: "ahead", day: dayOf(last.date), start: putStart, placedBy: "note" };
    } else if (session.fixed && session.cantAttend) {
      state = { kind: "away" };
    } else if (day < today) {
      state = { kind: "missed" };
    } else {
      state = { kind: "ahead", day, start, placedBy: "plan" };
    }
    const entry: Planned = {
      id: session.id,
      sport: sportKey(session),
      type: plain(session.sessionType),
      tier: session.tier,
      minutes: session.minutes,
      day,
      start,
      isFixed: session.fixed,
      inBlockedTime: session.inBlockedTime,
      state,
    };
    planned.set(session.id, entry);
    if (state.kind === "ahead") before.push(placeAt(entry, state.day, state.start, state.placedBy));
  }

  const added: { placed: Placed; source: AddedSession }[] = [];
  const spansOfTheNote: Span[] = [];
  const orders: { day: number; first: "strength" | "endurance" }[] = [];
  for (const assumption of assumptions) {
    if (assumption.kind === "add-session") {
      const source = assumption.session;
      const placed: Placed = {
        id: source.id,
        sport: sportKey(source),
        type: plain(source.sessionType),
        tier: "optional",
        minutes: source.minutes,
        day: dayOf(source.date),
        start: optionalMinute(source.start),
        isAdded: true,
        isFixed: false,
        placedBy: "note",
        inBlockedTime: false,
      };
      added.push({ placed, source });
      before.push(placed);
    } else if (assumption.kind === "block" || assumption.kind === "open") {
      spansOfTheNote.push(toSpan(assumption, assumption.kind === "block", dayOf));
    } else if (assumption.kind === "order") {
      orders.push({ day: dayOf(assumption.date), first: assumption.first });
    }
  }

  return {
    today,
    now: minuteNumber(request.requestedAt),
    planned,
    added,
    before,
    logged,
    next: request.nextPlan.map((session: PlannedSession) => ({
      sport: sportKey(session),
      type: plain(session.sessionType),
      tier: session.tier,
      day: dayOf(session.date),
    })),
    plannedIds,
    spans: [...request.blocked.map((time) => toSpan(time, true, dayOf)), ...spansOfTheNote],
    spansOfTheNote,
    held,
    orders,
  };
}

function toSpan(time: TimeSpan, isBlocked: boolean, dayOf: (date: string) => number): Span {
  return {
    day: dayOf(time.date),
    from: minuteNumber(time.start),
    to: minuteNumber(time.end),
    sports: time.sports?.map(sportKey),
    isBlocked,
  };
}

function placeAt(
  session: Planned,
  day: number,
  start: number | undefined,
  placedBy: Giver,
): Placed {
  const { id, sport, type, tier, minutes, isFixed, inBlockedTime } = session;
  const kind = { sport, type, tier };
  return { ...kind, id, minutes, isFixed, inBlockedTime, day, start, placedBy, isAdded: false };
}

/** The week before the edits, without the sessions that an edit names, and with those it places. */
function weekAfter(request: ReplanRequest, week: Week, edits: readonly Edit[]): Placed[] {
  const monday = dayNumber(request.weekStart);
  const named = new Set<string>(edits.map((edit) => edit.sessionId));
  const after = week.before.filter((session) => session.isAdded || !named.has(session.id));
  for (const edit of edits) {
    if (edit.kind === "drop") continue;
    const session = week.planned.get(edit.sessionId);
    if (session === undefined) continue;
    after.push(placeAt(session, dayNumber(edit.date) - monday, optionalMinute(edit.start), "edit"));
  }
  return after;
}

// ---------------------------------------------------------------- room on a day

/** One entry for each minute of the day, 1 where the last span over it blocks it for the sport. */
function blockedMinutes(spans: readonly Span[], day: number, sport: string): Uint8Array {
  const minutes = new Uint8Array(MINUTES_IN_DAY);
  for (const span of spans) {
    if (span.day !== day) continue;
    if (span.sports !== undefined && !span.sports.includes(sport)) continue;
    // A span with its end before its start holds no minute.
    if (span.from < span.to) minutes.fill(span.isBlocked ? 1 : 0, span.from, span.to);
  }
  return minutes;
}

/**
 * Whether some start time before 24:00 leaves the session on free minutes only.
 * A session that may run past 24:00 needs no free minutes after it.
 */
function hasRoom(taken: Uint8Array, minutes: number, mayRunPast: boolean): boolean {
  let free = 0;
  for (let minute = 0; minute < MINUTES_IN_DAY; minute++) {
    free = taken[minute] === 0 ? free + 1 : 0;
    if (free >= minutes) return true;
  }
  return mayRunPast && free > 0;
}

function take(taken: Uint8Array, from: number, minutes: number): void {
  taken.fill(1, from, Math.min(from + minutes, MINUTES_IN_DAY));
}

/** Only an edit has to end its session by 24:00. */
function mayRunPastMidnight(session: Placed): boolean {
  return session.placedBy !== "edit";
}

/** Whether a session that is ahead, where the plan gave it its place, began before the request. */
function hasStarted(
  week: Week,
  { placedBy, day, start }: Pick<Placed, "placedBy" | "day" | "start">,
): boolean {
  return placedBy === "plan" && day === week.today && start !== undefined && start < week.now;
}

/** The table under "Room on a day", and the hours that done sessions hold. 1 is closed. */
function closedMinutes(week: Week, session: Placed): Uint8Array {
  const { day, sport, start, minutes, placedBy } = session;
  const passed = day === week.today ? week.now : 0;
  // The blocked times, with the passed hours except for a session of the plan.
  let closed = blockedMinutes(week.spans, day, sport);
  if (placedBy !== "plan") take(closed, 0, passed);

  const isNoOtherWayLeft = start !== undefined || !hasRoom(closed, minutes, true);
  if (placedBy === "note" && isNoOtherWayLeft) {
    closed = new Uint8Array(MINUTES_IN_DAY);
    take(closed, 0, passed);
  }
  if (placedBy === "plan" && session.inBlockedTime && isNoOtherWayLeft) {
    closed = blockedMinutes(week.spansOfTheNote, day, sport);
  }

  for (const hours of week.held) {
    if (hours.day === day) take(closed, hours.from, hours.minutes);
  }
  return closed;
}

/** The sessions of one day that do not fit beside the others, with all of them decided at once. */
function misfits(week: Week, sessions: readonly Placed[]): Set<Placed> {
  const out = new Set<Placed>();
  const timed: { session: Placed; from: number; to: number }[] = [];
  for (const session of sessions) {
    const from = session.start;
    if (from !== undefined) timed.push({ session, from, to: from + session.minutes });
  }

  for (const { session, from, to } of timed) {
    if (hasStarted(week, session)) continue;
    if (to > MINUTES_IN_DAY && !mayRunPastMidnight(session)) out.add(session);
    const closed = closedMinutes(week, session);
    for (let minute = from; minute < to && minute < MINUTES_IN_DAY; minute++) {
      if (closed[minute] === 1) out.add(session);
    }
    for (const other of timed) {
      if (other.session !== session && from < other.to && other.from < to) out.add(session);
    }
  }

  const alone: { session: Placed; taken: Uint8Array }[] = [];
  for (const session of sessions) {
    if (session.start !== undefined) continue;
    const taken = closedMinutes(week, session);
    for (const other of timed) take(taken, other.from, other.session.minutes);
    if (hasRoom(taken, session.minutes, mayRunPastMidnight(session)))
      alone.push({ session, taken });
    else out.add(session);
  }
  if (alone.length > 1 && !fitTogether(alone)) {
    for (const { session } of alone) out.add(session);
  }
  return out;
}

/** Whether some day from the day of the request to Sunday has room for it, as an edit places it. */
function hasRoomOnSomeDay(week: Week, session: Planned, beside: readonly Placed[]): boolean {
  for (let day = week.today; day <= SUNDAY; day++) {
    const itself = placeAt(session, day, undefined, "edit");
    const there = beside.filter((other) => other.day === day);
    if (!misfits(week, [...there, itself]).has(itself)) return true;
  }
  return false;
}

/**
 * Searches the orders in which the sessions can follow one another. In a given
 * order, starting each one as early as possible is never worse. An order is
 * left early when the same sessions already ended as soon in another order.
 * After a session that runs past 24:00, no start is left for another one.
 */
function fitTogether(
  sessions: readonly { readonly session: Placed; readonly taken: Uint8Array }[],
): boolean {
  // For each session, the first start from each minute on, or -1 when there is none.
  const firstStarts = sessions.map(({ session, taken }) => {
    const starts = new Int16Array(MINUTES_IN_DAY + 1).fill(-1);
    const mayRunPast = mayRunPastMidnight(session);
    let free = 0;
    for (let minute = MINUTES_IN_DAY - 1; minute >= 0; minute--) {
      free = taken[minute] === 0 ? free + 1 : 0;
      const isFreeToMidnight = free > 0 && minute + free === MINUTES_IN_DAY;
      const isLongEnough = free >= session.minutes || (mayRunPast && isFreeToMidnight);
      starts[minute] = isLongEnough ? minute : (starts[minute + 1] ?? -1);
    }
    return starts;
  });

  const soonestEnd = new Map<number, number>();
  const isPlaced = sessions.map(() => false);
  const placeRest = (count: number, placedKey: number, clock: number): boolean => {
    if (count === sessions.length) return true;
    const known = soonestEnd.get(placedKey);
    if (known !== undefined && known <= clock) return false;
    soonestEnd.set(placedKey, clock);
    for (const [index, { session }] of sessions.entries()) {
      if (isPlaced[index]) continue;
      const start = firstStarts[index]?.[clock] ?? -1;
      if (start < 0) continue;
      isPlaced[index] = true;
      if (placeRest(count + 1, placedKey + 2 ** index, start + session.minutes)) return true;
      isPlaced[index] = false;
    }
    return false;
  };
  return placeRest(0, 0, 0);
}

/** Whether a fixed session can stay, as L2 says. */
function canStay(week: Week, session: Planned): boolean {
  const { state } = session;
  if (state.kind !== "ahead") return false;
  const itself = week.before.find((placed) => !placed.isAdded && placed.id === session.id);
  if (itself === undefined) return false;
  const beside = week.before.filter(
    (placed) => placed.day === state.day && (placed.placedBy === "note" || placed.isFixed),
  );
  // It is fixed, so it is one of those sessions itself.
  return !misfits(week, beside).has(itself);
}

/** Whether a session can still take place, as L4 says. */
function canTakePlace(week: Week, session: Planned): boolean {
  const { state } = session;
  if (state.kind !== "ahead") return false;
  if (session.isFixed) return canStay(week, session);
  if (state.day >= week.today) {
    const itself = placeAt(session, state.day, state.start, state.placedBy);
    if (misfits(week, [itself]).size === 0) return true;
  }
  return hasRoomOnSomeDay(week, session, []);
}

// ---------------------------------------------------------------- the limits

function breaksOf(rule: RuleId, ids: ReadonlySet<PlannedSessionId>): Break[] {
  return [...ids].map((id) => ({ rule, sessionIds: [id] }));
}

function breaksOfL1(week: Week, edits: readonly Edit[]): Break[] {
  const ids = new Set<PlannedSessionId>();
  for (const edit of edits) {
    const state = week.planned.get(edit.sessionId)?.state;
    if (state === undefined || state.kind === "done") ids.add(edit.sessionId);
    if (state?.kind === "ahead" && state.placedBy === "note") ids.add(edit.sessionId);
    if (state?.kind === "ahead" && hasStarted(week, state)) ids.add(edit.sessionId);
    if (state?.kind === "given up" && edit.kind !== "drop") ids.add(edit.sessionId);
    if (edits.filter((other) => other.sessionId === edit.sessionId).length > 1) {
      ids.add(edit.sessionId);
    }
  }

  for (const [index, { placed, source }] of week.added.entries()) {
    const others = week.added.filter((_, otherIndex) => otherIndex !== index);
    const hasUsedId =
      week.plannedIds.has(placed.id) || others.some((other) => other.placed.id === placed.id);
    if (hasUsedId) ids.add(placed.id);

    const ofSport = week.logged.filter((logged) => logged.sport === placed.sport);
    if (source.fromLogs.includes("sessionType")) {
      if (!ofSport.some((logged) => logged.type === placed.type)) ids.add(placed.id);
    }
    if (source.fromLogs.includes("minutes")) {
      if (placed.minutes !== lengthFromLogs(ofSport)) ids.add(placed.id);
    }

    if (!source.isExtra && dayHasSport(week, placed, others)) ids.add(placed.id);
  }
  return breaksOf("L1", ids);
}

/** The average plus 10%, rounded up to 5 minutes, in whole numbers so that nothing is lost. */
function lengthFromLogs(logged: readonly Logged[]): number | undefined {
  if (logged.length === 0) return undefined;
  let sum = 0;
  for (const { minutes } of logged) sum += minutes;
  // The length is the smallest 5 × n with 5 × n ≥ (sum ÷ count) × 11 ÷ 10.
  const top = sum * 11;
  const bottom = logged.length * 50;
  const rest = top % bottom;
  const steps = (top - rest) / bottom + (rest === 0 ? 0 : 1);
  return steps * 5;
}

/** Whether the day of an added session already has a session of its sport (D87). */
function dayHasSport(
  week: Week,
  placed: Placed,
  others: readonly { readonly placed: Placed; readonly source: AddedSession }[],
): boolean {
  for (const session of week.planned.values()) {
    const { state } = session;
    if (state.kind !== "ahead" || state.day !== placed.day) continue;
    if (session.sport === placed.sport && canTakePlace(week, session)) return true;
  }
  for (const logged of week.logged) {
    if (logged.day === placed.day && logged.sport === placed.sport && logged.isPlanned) {
      return true;
    }
  }
  return others.some(
    (other) =>
      !other.source.isExtra &&
      other.placed.day === placed.day &&
      other.placed.sport === placed.sport,
  );
}

function breaksOfL2(
  week: Week,
  edits: readonly Edit[],
  isLighterWeek: boolean,
  dayOf: (date: string) => number,
): Break[] {
  const ids = new Set<PlannedSessionId>();
  for (const edit of edits) {
    const session = week.planned.get(edit.sessionId);
    if (edit.kind === "move") {
      if (session?.isFixed) ids.add(edit.sessionId);
    } else if (edit.kind === "drop") {
      if (session?.isFixed && !isLighterWeek && canStay(week, session)) ids.add(edit.sessionId);
    } else {
      if (session === undefined || session.state.kind !== "away") ids.add(edit.sessionId);
      if (session !== undefined && dayOf(edit.date) === session.day) {
        const start = optionalMinute(edit.start);
        const isApart =
          start !== undefined &&
          session.start !== undefined &&
          (start + session.minutes <= session.start || session.start + session.minutes <= start);
        if (!isApart) ids.add(edit.sessionId);
      }
    }
  }
  return breaksOf("L2", ids);
}

function breaksOfL3(week: Week, after: readonly Placed[]): Break[] {
  const breaks: Break[] = [];
  for (const { id, day } of after) {
    if (day < week.today || day > SUNDAY) breaks.push({ rule: "L3", sessionIds: [id] });
  }
  for (let day = week.today; day <= SUNDAY; day++) {
    const sessions = after.filter((session) => session.day === day);
    if (sessions.length === 0) continue;
    for (const { id } of misfits(week, sessions)) breaks.push({ rule: "L3", sessionIds: [id] });
  }
  return breaks;
}

function breaksOfL4(week: Week, edits: readonly Edit[], after: readonly Placed[]): Break[] {
  const ids = new Set<PlannedSessionId>();
  for (const edit of edits) {
    if (edit.kind !== "drop") continue;
    const session = week.planned.get(edit.sessionId);
    if (session === undefined || session.tier !== "key") continue;
    const { sport } = session;
    if (!after.some((other) => other.tier === "optional" && other.sport === sport)) continue;
    if (canTakePlace(week, session)) ids.add(edit.sessionId);
  }
  return breaksOf("L4", ids);
}

function breaksOfL5(
  week: Week,
  edits: readonly Edit[],
  isLighterWeek: boolean,
  dayOf: (date: string) => number,
): Break[] {
  if (!isLighterWeek) return [];
  const ids = new Set<PlannedSessionId>(week.added.map(({ placed }) => placed.id));
  for (const edit of edits) {
    if (edit.kind === "substitute") ids.add(edit.sessionId);
    if (edit.kind === "move") {
      const session = week.planned.get(edit.sessionId);
      if (session !== undefined && dayOf(edit.date) <= session.day) ids.add(edit.sessionId);
    }
  }
  return breaksOf("L5", ids);
}

// ---------------------------------------------------------------- the preferences

function rank(tier: Tier | undefined): number {
  return tier === "key" ? 3 : tier === "supporting" ? 2 : 1;
}

function breaksOfP1(week: Week, after: readonly Placed[]): Break[] {
  type Timed = Kind & {
    readonly id: PlannedSessionId | undefined;
    readonly day: number;
    readonly from: number;
    readonly to: number;
  };
  const timed: Timed[] = [];
  for (const { id, sport, type, tier, day, start, minutes } of after) {
    if (start === undefined) continue;
    timed.push({ id, sport, type, tier, day, from: start, to: start + minutes });
  }
  for (const { sport, type, tier, day, holdsFrom, minutes } of week.logged) {
    if (holdsFrom === undefined) continue;
    timed.push({ id: undefined, sport, type, tier, day, from: holdsFrom, to: holdsFrom + minutes });
  }

  const breaks: Break[] = [];
  for (const gym of timed) {
    if (gym.sport !== "gym") continue;
    for (const run of timed) {
      if (run.sport !== "trail-running" || run.day !== gym.day) continue;
      const sessionIds = [gym.id, run.id].filter((id) => id !== undefined);
      if (sessionIds.length === 0) continue;
      const isGymFirst = gym.from < run.from;
      const isRunFirst = run.from < gym.from;
      const gap = isGymFirst ? run.from - gym.to : gym.from - run.to;
      const isTooClose = gap < HOURS_APART;
      const orders = week.orders.filter((order) => order.day === gym.day);
      const isWrongOrder =
        orders.length > 0
          ? orders.some(({ first }) => (first === "strength" ? !isGymFirst : !isRunFirst))
          : (isGymFirst && rank(gym.tier) < rank(run.tier)) ||
            (isRunFirst && rank(run.tier) < rank(gym.tier));
      if (isTooClose || isWrongOrder) breaks.push({ rule: "P1", sessionIds });
    }
  }
  return breaks;
}

type Area = (typeof AREAS)[number];

function isExpectedHigh(week: Week, session: Kind, area: Area): boolean {
  const average = (isLike: (logged: Logged) => boolean): { sum: number; count: number } => {
    let sum = 0;
    let count = 0;
    for (const logged of week.logged) {
      const rating = logged.ratings[area];
      if (rating === undefined || logged.sport !== session.sport || !isLike(logged)) continue;
      sum += rating;
      count++;
    }
    return { sum, count };
  };
  const ofType = average((logged) => logged.type === session.type);
  if (ofType.count >= ENOUGH_RATINGS) return ofType.sum >= HIGH * ofType.count;
  if (session.tier === undefined) return false;
  const ofTier = average((logged) => logged.tier === session.tier);
  return ofTier.count >= ENOUGH_RATINGS && ofTier.sum >= HIGH * ofTier.count;
}

function breaksOfP2(week: Week, after: readonly Placed[]): Break[] {
  type Rated = Kind & {
    readonly id: PlannedSessionId | undefined;
    readonly day: number;
    readonly ratings: LoggedSession["ratings"];
  };
  const inWeek = after.map((session): Rated => ({ ...session, ratings: {} }));
  const outside: Rated[] = [
    ...week.logged.map((session) => ({ ...session, id: undefined })),
    ...week.next.map((session) => ({ ...session, id: undefined, ratings: {} })),
  ];
  const isHigh = (session: Rated, area: Area): boolean => {
    const rating = session.ratings[area];
    return rating === undefined ? isExpectedHigh(week, session, area) : rating >= HIGH;
  };

  const breaks: Break[] = [];
  for (const [index, session] of inWeek.entries()) {
    for (const other of [...inWeek.slice(index + 1), ...outside]) {
      if (Math.abs(session.day - other.day) !== 1) continue;
      if (AREAS.some((area) => isHigh(session, area) && isHigh(other, area))) {
        const sessionIds = [session.id, other.id].filter((id) => id !== undefined);
        breaks.push({ rule: "P2", sessionIds });
      }
    }
  }
  return breaks;
}

function breaksOfP3(week: Week, edits: readonly Edit[]): Break[] {
  const breaks: Break[] = [];
  for (const edit of edits) {
    if (edit.kind !== "move") continue;
    const session = week.planned.get(edit.sessionId);
    if (session === undefined || session.state.kind !== "missed" || session.tier === "key")
      continue;
    if (!hasRoomOnSomeDay(week, session, week.before)) {
      breaks.push({ rule: "P3", sessionIds: [session.id] });
    }
  }
  return breaks;
}

function isExplained(proposal: Proposal, { rule, sessionIds }: Break): boolean {
  return proposal.exceptions.some(
    (exception) =>
      exception.rule === rule &&
      sessionIds.includes(exception.sessionId) &&
      !isBlank(exception.why),
  );
}

// ---------------------------------------------------------------- the verdict

export function bruteForceVerdict(request: ReplanRequest, proposal: Proposal): Verdict {
  const noteMentions = moreSerious(mentionInWords(request.note), proposal.noteMentions);
  if (noteMentions === "emergency" && request.continuesPastEmergency !== true) {
    return { kind: "withheld", noteMentions, breaks: [{ rule: "L5", sessionIds: [] }] };
  }

  const week = readWeek(request, proposal);
  const { edits } = proposal;
  const isLighterWeek = proposal.idea === "lighter-week";
  const monday = dayNumber(request.weekStart);
  const dayOf = (date: string) => dayNumber(date) - monday;

  const first = [
    ...breaksOfL1(week, edits),
    ...breaksOfL2(week, edits, isLighterWeek, dayOf),
    ...breaksOfL5(week, edits, isLighterWeek, dayOf),
  ];
  if (first.length > 0) return { kind: "rejected", noteMentions, breaks: first };

  const after = weekAfter(request, week, edits);
  const second = [...breaksOfL3(week, after), ...breaksOfL4(week, edits, after)];
  if (second.length > 0) return { kind: "rejected", noteMentions, breaks: second };

  const third = [
    ...breaksOfP1(week, after),
    ...breaksOfP2(week, after),
    ...breaksOfP3(week, edits),
  ];
  const unexplained = third.filter((found) => !isExplained(proposal, found));
  if (unexplained.length > 0) return { kind: "rejected", noteMentions, breaks: unexplained };
  return { kind: "accepted", noteMentions, breaks: third };
}

// ---------------------------------------------------------------- all proposals of one replan

/** Every session of a week as text, each one once. */
function describeWeek(sessions: readonly Placed[]): Set<string> {
  return new Set(
    sessions.map(({ id, sport, type, tier, minutes, day, start }) =>
      JSON.stringify([id, sport, type, tier, minutes, day, start ?? "no start time"]),
    ),
  );
}

function isSameWeek(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  return a.size === b.size && [...a].every((session) => b.has(session));
}

/** Whether a planned session is missing from the week after and still fits there (D94). */
function leavesOutWhatFits(week: Week, after: readonly Placed[]): boolean {
  for (const session of week.planned.values()) {
    if (session.isFixed) continue;
    if (session.state.kind !== "ahead" && session.state.kind !== "missed") continue;
    if (after.some(({ id }) => id === session.id)) continue;
    if (hasRoomOnSomeDay(week, session, after)) return true;
  }
  return false;
}

/** Whether a day with a session of the week after has more than two, with the logged ones. */
function hasCrowdedDay(week: Week, after: readonly Placed[]): boolean {
  return after.some(({ day }) => {
    const inWeek = after.filter((session) => session.day === day).length;
    const logged = week.logged.filter((session) => session.day === day).length;
    return inWeek + logged > 2;
  });
}

/** The number of sessions that only one of the two weeks has, or that they have elsewhere. */
function countChanges(before: readonly Placed[], after: readonly Placed[]): number {
  let changes = 0;
  for (const session of before) {
    const same = after.find(({ id }) => id === session.id);
    if (same === undefined || same.day !== session.day || same.start !== session.start) changes++;
  }
  for (const session of after) {
    if (!before.some(({ id }) => id === session.id)) changes++;
  }
  return changes;
}

export function bruteForceReview(request: ReplanRequest, proposals: readonly Proposal[]): Review {
  const judged = proposals.map((proposal) => {
    const week = readWeek(request, proposal);
    const after = weekAfter(request, week, proposal.edits);
    const verdict = bruteForceVerdict(request, proposal);
    return { idea: proposal.idea, week, after, verdict, isAccepted: verdict.kind === "accepted" };
  });

  const weeks = judged.map(({ after }) => describeWeek(after));
  const repeats: number[] = [];
  for (const [index, week] of weeks.entries()) {
    if (weeks.slice(0, index).some((earlier) => isSameWeek(earlier, week))) repeats.push(index);
  }

  const verdicts = judged.map(({ verdict }) => verdict);
  const callsForLighterWeek = verdicts.some(({ noteMentions }) => noteMentions !== "nothing");
  const isWithheld = verdicts.some(({ kind }) => kind === "withheld");
  const hasLighterWeek = judged.some(
    ({ idea, isAccepted }) => isAccepted && idea === "lighter-week",
  );

  const changes = judged.map(({ week, after }) => countChanges(week.before, after));
  const misnamed: number[] = [];
  for (const [index, { idea, week, after, isAccepted }] of judged.entries()) {
    if (!isAccepted) continue;
    const own = changes[index] ?? 0;
    const isUntrue =
      (idea === "keep-everything" && leavesOutWhatFits(week, after)) ||
      (idea === "easier-days" && hasCrowdedDay(week, after)) ||
      (idea === "smallest-change" &&
        judged.some((other, at) => other.isAccepted && (changes[at] ?? 0) < own));
    if (isUntrue) misnamed.push(index);
  }

  return {
    verdicts,
    repeats,
    lacksLighterWeek: callsForLighterWeek && !isWithheld && !hasLighterWeek,
    misnamed,
  };
}
