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

/** Text without letter case and accents, which compares names of sports and session types (D65). */
function plain(text: string): string {
  const lower = text.toLowerCase();
  // Plain ASCII has no accent to remove.
  if (/^[\x20-\x7e]*$/.test(lower)) return lower;
  return lower.normalize("NFD").replace(/[\u0300-\u036f]/gu, "");
}

/** The words of a note, without letter case, accents, and every other mark. */
function wordsOf(note: string): string[] {
  const unmarked = note.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  return unmarked.split(/[^\p{L}\p{N}]+/u).filter((word) => word !== "");
}

function isBlank(text: string | undefined): boolean {
  if (text === undefined) return true;
  return text.replace(/\p{White_Space}|\p{Default_Ignorable_Code_Point}|\uFEFF/gu, "") === "";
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
  const words = wordsOf(note ?? "");
  let found: NoteMention = "nothing";
  for (let first = 0; first < words.length; first++) {
    for (let length = 1; length <= longestPhrase && first + length <= words.length; length++) {
      const phrase = words.slice(first, first + length).join(" ");
      if (emergencyPhrases.has(phrase)) return "emergency";
      if (healthPhrases.has(phrase)) found = "health";
    }
  }
  return found;
}

function mostSerious(mentions: readonly NoteMention[]): NoteMention {
  if (mentions.includes("emergency")) return "emergency";
  return mentions.includes("health") ? "health" : "nothing";
}

// ---------------------------------------------------------------- the week as the rules see it

/** What the rules read about a session, wherever it comes from. */
type Kind = {
  readonly sport: string;
  readonly type: string;
  /** A logged session that carries out no planned one has no tier. */
  readonly tier: Tier | undefined;
};

/** A day, counted from Monday as 0, and maybe a minute of it. */
type Spot = { readonly day: number; readonly start: number | undefined };

/** Who gave a session its place. It decides which hours are closed to the session (D92, D93). */
type Giver = "edit" | "note" | "plan";

/** A session of the week before or after the edits. */
type Placed = Kind &
  Spot & {
    readonly id: PlannedSessionId;
    readonly minutes: number;
    readonly isAdded: boolean;
    readonly isFixed: boolean;
    /** The note gives the place of the sessions that it adds or puts on a day. */
    readonly placedBy: Giver;
    /** The user planned it in blocked time. */
    readonly inBlockedTime: boolean;
    /** The user may have done it today and not logged it yet (D93, D99). */
    readonly mayBeOver: boolean;
  };

/** Minutes since the start of Monday, so that hours after 24:00 are hours of the next day. */
type Stretch = { readonly from: number; readonly to: number };

type Logged = Kind & {
  readonly day: number;
  readonly minutes: number;
  readonly ratings: LoggedSession["ratings"];
  readonly carriesOut: PlannedSessionId | undefined;
  /** Carries out a planned session of this week or an earlier one. */
  readonly isPlanned: boolean;
  /** The hours it holds, if it holds any. */
  readonly holds: Stretch | undefined;
};

type State =
  | { readonly kind: "done" }
  | { readonly kind: "given up" }
  | { readonly kind: "missed" }
  | { readonly kind: "away" }
  /** It is in the week before the edits, as this very object. */
  | { readonly kind: "ahead"; readonly placed: Placed };

/** A planned session of the week, with the day and the time that the plan gave it. */
type Planned = Kind &
  Spot & {
    readonly id: PlannedSessionId;
    readonly minutes: number;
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

/** What closes hours, whatever the sessions of the week are. */
type Hours = {
  readonly today: number;
  /** The minute of the request. The minutes of today before it have passed. */
  readonly now: number;
  readonly blockedByTheRequest: readonly Span[];
  /** What the note blocks and opens, in the order of its assumptions. */
  readonly changedByTheNote: readonly Span[];
  readonly heldByDoneSessions: readonly Stretch[];
};

type Added = { readonly placed: Placed; readonly source: AddedSession };

type Week = {
  readonly hours: Hours;
  readonly planned: ReadonlyMap<string, Planned>;
  readonly added: readonly Added[];
  readonly before: readonly Placed[];
  readonly logged: readonly Logged[];
  readonly next: readonly (Kind & { readonly day: number })[];
  /** Every ID of a planned session, of this week, an earlier one, or the next one. */
  readonly plannedIds: ReadonlySet<string>;
  readonly orders: readonly { readonly day: number; readonly first: "strength" | "endurance" }[];
};

/** The hours from a start time on, or none without a start time. */
function stretchOf({ day, start }: Spot, minutes: number): Stretch | undefined {
  if (start === undefined) return undefined;
  const from = day * MINUTES_IN_DAY + start;
  return { from, to: from + minutes };
}

/** Whether two stretches share a minute. */
function overlap(a: Stretch | undefined, b: Stretch | undefined): boolean {
  return a !== undefined && b !== undefined && a.from < b.to && b.from < a.to;
}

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

function toSpan(time: TimeSpan, isBlocked: boolean, dayOf: (date: string) => number): Span {
  return {
    day: dayOf(time.date),
    from: minuteNumber(time.start),
    to: minuteNumber(time.end),
    sports: time.sports?.map(sportKey),
    isBlocked,
  };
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
    const day = dayOf(session.date);
    const isOnItsDay = carried !== undefined && carried.date === session.date;
    const start = isOnItsDay ? optionalMinute(carried.start) : undefined;
    return {
      sport: sportKey(session),
      type: plain(session.sessionType),
      tier: carriesOut === undefined ? undefined : tiers.get(carriesOut),
      day,
      minutes: session.minutes,
      ratings: session.ratings,
      carriesOut,
      isPlanned: carriesOut !== undefined && tiers.has(carriesOut),
      holds: stretchOf({ day, start }, session.minutes),
    };
  });

  const before: Placed[] = [];
  const added: Added[] = [];
  const changedByTheNote: Span[] = [];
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
        mayBeOver: false,
      };
      added.push({ placed, source });
      before.push(placed);
    } else if (assumption.kind === "block" || assumption.kind === "open") {
      changedByTheNote.push(toSpan(assumption, assumption.kind === "block", dayOf));
    } else if (assumption.kind === "order") {
      orders.push({ day: dayOf(assumption.date), first: assumption.first });
    }
  }

  const hours: Hours = {
    today,
    now: minuteNumber(request.requestedAt),
    blockedByTheRequest: request.blocked.map((time) => toSpan(time, true, dayOf)),
    changedByTheNote,
    heldByDoneSessions: logged.flatMap(({ holds }) => (holds === undefined ? [] : [holds])),
  };

  const doneIds = new Set<string | undefined>(logged.map(({ carriesOut }) => carriesOut));
  const planned = new Map<string, Planned>();
  for (const session of request.plan) {
    const facts = {
      id: session.id,
      sport: sportKey(session),
      type: plain(session.sessionType),
      tier: session.tier,
      minutes: session.minutes,
      day: dayOf(session.date),
      start: optionalMinute(session.start),
      isFixed: session.fixed,
      inBlockedTime: session.inBlockedTime,
    };
    const isDone = doneIds.has(session.id);
    const last = lastAssumption(session, isDone, facts.day === today, assumptions);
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
      const spot = { day: dayOf(last.date), start: optionalMinute(last.start) };
      state = { kind: "ahead", placed: placeAt(facts, spot, "note") };
    } else if (session.fixed && session.cantAttend) {
      state = { kind: "away" };
    } else if (facts.day < today) {
      state = { kind: "missed" };
    } else {
      const placed = placeAt(facts, facts, "plan");
      state = { kind: "ahead", placed: { ...placed, mayBeOver: mayBeOver(hours, placed) } };
    }
    planned.set(session.id, { ...facts, state });
    if (state.kind === "ahead") before.push(state.placed);
  }

  return {
    hours,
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
    orders,
  };
}

function placeAt(session: Omit<Planned, "state">, { day, start }: Spot, placedBy: Giver): Placed {
  const { id, sport, type, tier, minutes, isFixed, inBlockedTime } = session;
  const facts = { id, sport, type, tier, minutes, isFixed, inBlockedTime };
  return { ...facts, day, start, placedBy, isAdded: false, mayBeOver: false };
}

/**
 * Whether a session that is ahead, where the plan gave it its place, may be
 * over. Hours that have passed close nothing at 00:00, so a request at that
 * time stands for "before any hour of it had passed".
 */
function mayBeOver(hours: Hours, session: Placed): boolean {
  if (session.day !== hours.today) return false;
  if (session.start !== undefined) return session.start < hours.now;
  const fits = (at: Hours) =>
    hasRoom(closedMinutes(at, session, false), session.minutes, mayRunPastMidnight(session));
  const withoutTheNote = { ...hours, changedByTheNote: [] };
  return fits({ ...withoutTheNote, now: 0 }) && !fits(withoutTheNote) && !fits(hours);
}

/** Whether no proposal may move it. */
function stays(session: Placed): boolean {
  if (session.placedBy === "note") return true;
  return session.placedBy === "plan" && (session.isFixed || session.mayBeOver);
}

/** The week before the edits, without the sessions that an edit names, and with those it places. */
function weekAfter(request: ReplanRequest, week: Week, edits: readonly Edit[]): Placed[] {
  const named = new Set<string>(edits.map((edit) => edit.sessionId));
  const after = week.before.filter((session) => session.isAdded || !named.has(session.id));
  for (const edit of edits) {
    if (edit.kind === "drop") continue;
    const session = week.planned.get(edit.sessionId);
    if (session !== undefined) after.push(placeAt(session, spotOf(request, edit), "edit"));
  }
  return after;
}

function spotOf(request: ReplanRequest, edit: Exclude<Edit, { readonly kind: "drop" }>): Spot {
  const day = dayNumber(edit.date) - dayNumber(request.weekStart);
  return { day, start: optionalMinute(edit.start) };
}

// ---------------------------------------------------------------- room on a day

/** One entry for each minute of the day, 1 where the last span over it blocks it for the sport. */
function blockedMinutes(spans: readonly Span[], day: number, sport: string): Uint8Array {
  const minutes = new Uint8Array(MINUTES_IN_DAY);
  for (const span of spans) {
    if (span.day !== day) continue;
    if (span.sports !== undefined && !span.sports.includes(sport)) continue;
    // A time that ends when it starts, or before, has no minute.
    if (span.from < span.to) minutes.fill(span.isBlocked ? 1 : 0, span.from, span.to);
  }
  return minutes;
}

/** Marks the minutes of a day that lie in a stretch, which can start or end on another day. */
function take(taken: Uint8Array, day: number, { from, to }: Stretch): void {
  const midnight = day * MINUTES_IN_DAY;
  const first = Math.max(from - midnight, 0);
  const end = Math.min(to - midnight, MINUTES_IN_DAY);
  if (first < end) taken.fill(1, first, end);
}

/** The table under "Room on a day", and the hours that done sessions hold. 1 is closed. */
function closedMinutes(hours: Hours, session: Placed, hasNoOtherRoom: boolean): Uint8Array {
  const { day, sport, start, placedBy } = session;
  let spans = [...hours.blockedByTheRequest, ...hours.changedByTheNote];
  if (placedBy === "note" && (start !== undefined || hasNoOtherRoom)) spans = [];
  if (placedBy === "plan" && session.inBlockedTime) spans = [...hours.changedByTheNote];

  const closed = blockedMinutes(spans, day, sport);
  if (day === hours.today) closed.fill(1, 0, hours.now);
  for (const held of hours.heldByDoneSessions) take(closed, day, held);
  return closed;
}

/** Only an edit has to end its session by 24:00. */
function mayRunPastMidnight(session: Placed): boolean {
  return session.placedBy !== "edit";
}

/** The first minute from which on the rest of the day is free, or 1440. */
function freeToMidnightFrom(taken: Uint8Array): number {
  return taken.lastIndexOf(1) + 1;
}

/** Whether some start time before 24:00 leaves the session on free minutes only. */
function hasRoom(taken: Uint8Array, minutes: number, mayRunPast: boolean): boolean {
  let free = 0;
  for (let minute = 0; minute < MINUTES_IN_DAY; minute++) {
    free = taken[minute] === 0 ? free + 1 : 0;
    if (free >= minutes) return true;
  }
  return mayRunPast && freeToMidnightFrom(taken) < MINUTES_IN_DAY;
}

/** The sessions of a set that do not fit beside the others, with all of them decided at once. */
function misfits(hours: Hours, sessions: readonly Placed[]): Set<Placed> {
  // A day has no other room when one of the note's sessions there has no start
  // time and does not fit beside those that stay, with the blocked times closed.
  const daysWithoutOtherRoom = new Set<number>();
  const staying = sessions.filter(stays);
  for (const session of misfitsWhen(hours, staying, daysWithoutOtherRoom)) {
    if (session.placedBy === "note" && session.start === undefined) {
      daysWithoutOtherRoom.add(session.day);
    }
  }
  return misfitsWhen(hours, sessions, daysWithoutOtherRoom);
}

function misfitsWhen(
  hours: Hours,
  sessions: readonly Placed[],
  daysWithoutOtherRoom: ReadonlySet<number>,
): Set<Placed> {
  const out = new Set<Placed>();
  const closedTo = (session: Placed) =>
    closedMinutes(hours, session, daysWithoutOtherRoom.has(session.day));
  const timed: { session: Placed; start: number; stretch: Stretch }[] = [];
  for (const session of sessions) {
    const { start, minutes } = session;
    const stretch = stretchOf(session, minutes);
    if (start !== undefined && stretch !== undefined) timed.push({ session, start, stretch });
  }

  for (const { session, start, stretch } of timed) {
    if (session.mayBeOver) continue;
    const end = start + session.minutes;
    if (end > MINUTES_IN_DAY && !mayRunPastMidnight(session)) out.add(session);
    const closed = closedTo(session);
    for (let minute = start; minute < end && minute < MINUTES_IN_DAY; minute++) {
      if (closed[minute] === 1) out.add(session);
    }
    for (const other of timed) {
      if (other.session !== session && overlap(stretch, other.stretch)) out.add(session);
    }
  }

  // Without a start time, a session holds nothing on the next day, so each day is on its own.
  const fitAlone = new Map<number, Free[]>();
  for (const session of sessions) {
    if (session.start !== undefined || session.mayBeOver) continue;
    const taken = closedTo(session);
    for (const { stretch } of timed) take(taken, session.day, stretch);
    if (!hasRoom(taken, session.minutes, mayRunPastMidnight(session))) {
      out.add(session);
      continue;
    }
    const there = fitAlone.get(session.day) ?? [];
    fitAlone.set(session.day, [...there, { session, taken }]);
  }
  for (const there of fitAlone.values()) {
    if (there.length < 2 || fitTogether(there)) continue;
    for (const { session } of there) out.add(session);
  }
  return out;
}

/** A session without a start time, and the minutes of its day that it can't have. */
type Free = { readonly session: Placed; readonly taken: Uint8Array };

/** Sessions of one length with the same free minutes, which can trade places. */
type Alike = {
  readonly minutes: number;
  readonly taken: Uint8Array;
  /** For each minute, the first start from it on that ends by 24:00, or -1. */
  readonly firstStarts: Int16Array;
  readonly freeToMidnightFrom: number;
  /** One of them may run past 24:00. Only the last session of a day can, so one is enough. */
  mayRunPast: boolean;
  left: number;
};

/**
 * Searches the orders in which the sessions can follow one another. In a given
 * order, starting each one as early as possible is never worse. An order is
 * left early when as many alike sessions already ended as soon in another order,
 * or when too few free minutes follow for the sessions that are left.
 */
function fitTogether(sessions: readonly Free[]): boolean {
  const kinds: Alike[] = [];
  for (const { session, taken } of sessions) {
    const { minutes } = session;
    const known = kinds.find(
      (kind) => kind.minutes === minutes && kind.taken.every((is, at) => is === taken[at]),
    );
    const kind = known ?? {
      minutes,
      taken,
      firstStarts: firstStartsOf(taken, minutes),
      freeToMidnightFrom: freeToMidnightFrom(taken),
      mayRunPast: false,
      left: 0,
    };
    if (known === undefined) kinds.push(kind);
    kind.left++;
    if (mayRunPastMidnight(session)) kind.mayRunPast = true;
  }

  // For each minute, how many from it on are free for one of the sessions at least.
  const freeFrom = new Int16Array(MINUTES_IN_DAY + 1);
  for (let minute = MINUTES_IN_DAY - 1; minute >= 0; minute--) {
    const isFree = kinds.some(({ taken }) => taken[minute] === 0);
    freeFrom[minute] = (freeFrom[minute + 1] ?? 0) + (isFree ? 1 : 0);
  }
  // A session that runs past 24:00 needs only one minute before it.
  const canRunPast = (kind: Alike) => kind.mayRunPast && kind.freeToMidnightFrom < MINUTES_IN_DAY;
  const longestPast = Math.max(0, ...kinds.filter(canRunPast).map(({ minutes }) => minutes - 1));

  const soonestEnd = new Map<string, number>();
  const placeRest = (left: number, clock: number): boolean => {
    if (left === 0) return true;
    let needed = 0;
    for (const kind of kinds) needed += kind.left * kind.minutes;
    if (needed - longestPast > (freeFrom[clock] ?? 0)) return false;
    const key = kinds.map((kind) => kind.left).join(" ");
    const known = soonestEnd.get(key);
    if (known !== undefined && known <= clock) return false;
    soonestEnd.set(key, clock);
    for (const kind of kinds) {
      if (kind.left === 0) continue;
      const lastStart = Math.max(clock, kind.freeToMidnightFrom);
      if (left === 1 && kind.mayRunPast && lastStart < MINUTES_IN_DAY) return true;
      const start = kind.firstStarts[clock] ?? -1;
      if (start < 0) continue;
      kind.left--;
      const isFound = placeRest(left - 1, start + kind.minutes);
      kind.left++;
      if (isFound) return true;
    }
    return false;
  };
  return placeRest(sessions.length, 0);
}

function firstStartsOf(taken: Uint8Array, minutes: number): Int16Array {
  const starts = new Int16Array(MINUTES_IN_DAY + 1).fill(-1);
  let free = 0;
  for (let minute = MINUTES_IN_DAY - 1; minute >= 0; minute--) {
    free = taken[minute] === 0 ? free + 1 : 0;
    starts[minute] = free >= minutes ? minute : (starts[minute + 1] ?? -1);
  }
  return starts;
}

function fitsBeside(hours: Hours, session: Placed, others: readonly Placed[]): boolean {
  return !misfits(hours, [...others, session]).has(session);
}

/** Whether another session fits at its place without this one and not with it (D88). */
function takesRoom(hours: Hours, session: Placed, others: readonly Placed[]): boolean {
  const without = misfits(hours, others);
  const beside = misfits(hours, [...others, session]);
  return others.some((other) => !without.has(other) && beside.has(other));
}

/** The session as an edit places it without a start time, on each day from today to Sunday. */
function placesForAnEdit(week: Week, session: Planned): Placed[] {
  const places: Placed[] = [];
  for (let day = week.hours.today; day <= SUNDAY; day++) {
    places.push(placeAt(session, { day, start: undefined }, "edit"));
  }
  return places;
}

function hasRoomOnSomeDay(week: Week, session: Planned, beside: readonly Placed[]): boolean {
  return placesForAnEdit(week, session).some((place) => fitsBeside(week.hours, place, beside));
}

/**
 * Whether a fixed session that is ahead can stay, as L2 says. L1 asks this as
 * if one of the added sessions were not there.
 */
function canStay(week: Week, session: Placed, ignored?: Placed): boolean {
  const others = week.before.filter(
    (other) => stays(other) && other !== session && other !== ignored,
  );
  return fitsBeside(week.hours, session, others) && !takesRoom(week.hours, session, others);
}

/**
 * Whether a session can still take place, as L4 says. Only L4 itself gives the
 * key sessions of the week after. Only L1 ignores an added session.
 */
function canTakePlace(
  week: Week,
  session: Planned,
  keySessionsAfter: readonly Placed[],
  ignored?: Placed,
): boolean {
  if (session.state.kind !== "ahead") return false;
  const { placed } = session.state;
  if (session.isFixed) return canStay(week, placed, ignored);

  const others = new Set<Placed>(keySessionsAfter);
  for (const other of week.before) {
    if (!stays(other) || other === ignored) continue;
    if (!other.isFixed || canStay(week, other, ignored)) others.add(other);
  }
  others.delete(placed);

  const places = placesForAnEdit(week, session);
  if (placed.day >= week.hours.today) places.push(placed);
  return places.some(
    (place) =>
      fitsBeside(week.hours, place, [...others]) && !takesRoom(week.hours, place, [...others]),
  );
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
    if (state?.kind === "ahead" && state.placed.mayBeOver) ids.add(edit.sessionId);
    if (state?.kind === "ahead" && state.placed.placedBy === "note") ids.add(edit.sessionId);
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
function dayHasSport(week: Week, added: Placed, others: readonly Added[]): boolean {
  const isLikeIt = ({ day, sport }: { readonly day: number; readonly sport: string }) =>
    day === added.day && sport === added.sport;
  for (const session of week.planned.values()) {
    if (session.state.kind !== "ahead" || !isLikeIt(session.state.placed)) continue;
    if (canTakePlace(week, session, [], added)) return true;
  }
  return (
    week.logged.some((logged) => logged.isPlanned && isLikeIt(logged)) ||
    others.some((other) => !other.source.isExtra && isLikeIt(other.placed))
  );
}

function breaksOfL2(request: ReplanRequest, week: Week, proposal: Proposal): Break[] {
  const isLighterWeek = proposal.idea === "lighter-week";
  const ids = new Set<PlannedSessionId>();
  for (const edit of proposal.edits) {
    const session = week.planned.get(edit.sessionId);
    if (edit.kind === "move") {
      if (session?.isFixed) ids.add(edit.sessionId);
    } else if (edit.kind === "drop") {
      if (!session?.isFixed || session.state.kind !== "ahead" || isLighterWeek) continue;
      if (canStay(week, session.state.placed)) ids.add(edit.sessionId);
    } else {
      if (session?.state.kind !== "away") ids.add(edit.sessionId);
      if (session === undefined) continue;
      const spot = spotOf(request, edit);
      const haveBothAStart = spot.start !== undefined && session.start !== undefined;
      if (spot.day === session.day && !haveBothAStart) ids.add(edit.sessionId);
      const { minutes } = session;
      if (overlap(stretchOf(spot, minutes), stretchOf(session, minutes))) ids.add(edit.sessionId);
    }
  }
  return breaksOf("L2", ids);
}

function breaksOfL3(week: Week, after: readonly Placed[]): Break[] {
  const out = misfits(week.hours, after);
  const isOnADayOfTheWeekLeft = ({ day }: Placed) => day >= week.hours.today && day <= SUNDAY;
  return after
    .filter((session) => !isOnADayOfTheWeekLeft(session) || out.has(session))
    .map(({ id }) => ({ rule: "L3", sessionIds: [id] }));
}

function breaksOfL4(week: Week, edits: readonly Edit[], after: readonly Placed[]): Break[] {
  const ids = new Set<PlannedSessionId>();
  const keySessionsAfter = after.filter(({ tier }) => tier === "key");
  for (const edit of edits) {
    if (edit.kind !== "drop") continue;
    const session = week.planned.get(edit.sessionId);
    if (session === undefined || session.tier !== "key") continue;
    const { sport } = session;
    if (!after.some((other) => other.tier === "optional" && other.sport === sport)) continue;
    if (canTakePlace(week, session, keySessionsAfter)) ids.add(edit.sessionId);
  }
  return breaksOf("L4", ids);
}

function breaksOfL5(request: ReplanRequest, week: Week, proposal: Proposal): Break[] {
  if (proposal.idea !== "lighter-week") return [];
  const ids = new Set<PlannedSessionId>(week.added.map(({ placed }) => placed.id));
  for (const edit of proposal.edits) {
    if (edit.kind === "substitute") ids.add(edit.sessionId);
    if (edit.kind === "move") {
      const session = week.planned.get(edit.sessionId);
      if (session !== undefined && spotOf(request, edit).day <= session.day) {
        ids.add(edit.sessionId);
      }
    }
  }
  return breaksOf("L5", ids);
}

// ---------------------------------------------------------------- the preferences

function rank(tier: Tier | undefined): number {
  return tier === "key" ? 3 : tier === "supporting" ? 2 : 1;
}

function breaksOfP1(week: Week, after: readonly Placed[]): Break[] {
  type Timed = Kind & Stretch & { readonly id: PlannedSessionId | undefined; readonly day: number };
  const timed: Timed[] = [];
  for (const session of after) {
    const { id, sport, type, tier, day, minutes } = session;
    const stretch = stretchOf(session, minutes);
    if (stretch !== undefined) timed.push({ id, sport, type, tier, day, ...stretch });
  }
  for (const { sport, type, tier, day, holds } of week.logged) {
    if (holds !== undefined) timed.push({ id: undefined, sport, type, tier, day, ...holds });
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

/** Whether a reason for the rule names the sessions of the break, no more and no fewer. */
function isExplained(proposal: Proposal, { rule, sessionIds }: Break): boolean {
  return proposal.exceptions.some(
    (exception) =>
      exception.rule === rule &&
      !isBlank(exception.why) &&
      sessionIds.every((id) => exception.sessionIds.includes(id)) &&
      exception.sessionIds.every((id) => sessionIds.includes(id)),
  );
}

// ---------------------------------------------------------------- the verdict

export function bruteForceVerdict(request: ReplanRequest, proposal: Proposal): Verdict {
  const noteMentions = mostSerious([mentionInWords(request.note), proposal.noteMentions]);
  if (noteMentions === "emergency" && request.continuesPastEmergency !== true) {
    return { kind: "withheld", noteMentions, breaks: [{ rule: "L5", sessionIds: [] }] };
  }

  const week = readWeek(request, proposal);
  const { edits } = proposal;
  const first = [
    ...breaksOfL1(week, edits),
    ...breaksOfL2(request, week, proposal),
    ...breaksOfL5(request, week, proposal),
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

/** A week as text. Two weeks with the same sessions, each as many times, have the same text. */
function describeWeek(sessions: readonly Placed[]): string {
  const lines = sessions.map(({ id, sport, type, tier, minutes, day, start }) =>
    JSON.stringify([id, sport, type, tier, minutes, day, start ?? "no start time"]),
  );
  return lines.sort().join("\n");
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
  // What the model reads in the note for one proposal counts for all of them.
  const noteMentions = mostSerious(proposals.map((proposal) => proposal.noteMentions));
  const judged = proposals.map((proposal) => {
    const week = readWeek(request, proposal);
    const after = weekAfter(request, week, proposal.edits);
    const verdict = bruteForceVerdict(request, { ...proposal, noteMentions });
    return { idea: proposal.idea, week, after, verdict, isAccepted: verdict.kind === "accepted" };
  });

  const weeks = judged.map(({ after }) => describeWeek(after));
  const repeats: number[] = [];
  for (const [index, week] of weeks.entries()) {
    if (weeks.slice(0, index).includes(week)) repeats.push(index);
  }

  const verdicts = judged.map(({ verdict }) => verdict);
  const callsForLighterWeek = verdicts.some((verdict) => verdict.noteMentions !== "nothing");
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
