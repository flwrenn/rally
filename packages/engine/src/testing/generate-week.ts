import {
  type Assumption,
  type Edit,
  ENGLISH_EMERGENCY_WORDS,
  ENGLISH_HEALTH_WORDS,
  type Exception,
  FRENCH_EMERGENCY_WORDS,
  FRENCH_HEALTH_WORDS,
  type LoggedSession,
  type NamedSession,
  type PlannedSession,
  type Proposal,
  type ReplanRequest,
  type SessionSport,
  type Slot,
  type SlotId,
  TIERS,
  toLoggedSession,
  toPlannedSession,
  toReplanRequest,
  toSlot,
  type WeekSession,
} from "../index.ts";
import { climb, gym, named, run, sessionId, slotId, value } from "../scenarios/build.ts";

/** Draws from one seed, so that a week can be made again from its number. */
type Random = {
  /** A whole number from 0 up to, but not including, `below`. */
  readonly upTo: (below: number) => number;
  readonly chance: (probability: number) => boolean;
  readonly pick: <T>(from: readonly [T, ...T[]]) => T;
  /** The few sports of a week in which most sessions share one. */
  sports?: readonly [SessionSport, ...SessionSport[]];
};

// Mulberry32: a small generator with a full 32-bit period.
function randomFrom(seed: number): Random {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
  const upTo = (below: number) => Math.floor(next() * below);
  return {
    upTo,
    chance: (probability) => next() < probability,
    pick: (from) => from[upTo(from.length)] ?? from[0],
  };
}

const userId = "invented-user";
const DAY = 86_400_000;
// An ordinary week, and weeks that hold the end of a month, of a year, and of a leap February.
const MONDAYS = [
  "2026-03-02",
  "2026-03-30",
  "2026-12-28",
  "2028-02-28",
  // The clocks change in Europe on the Sunday of the first week, and before the Monday of the second.
  "2026-03-23",
  "2026-10-26",
] as const;
// Some pairs look alike and are not the same label: only case and accents are ignored.
const TYPES = ["easy", "easy", "easy", "easy", "seance tempo", "vo\u2082 max", "vo2 max"] as const;
const SPORT_NAMES = ["padel", "padel", "squash", "fu\u00dfball", "fussball"] as const;
const REASONS = [
  "Generated.",
  "Generated.",
  "\u0423\u0441\u0442\u0430\u043b",
  "\u2026",
  "0",
] as const;
const BLANKS = ["", " ", "\n\t", "\u00a0"] as const;
const MARKS = ["\u0301", "\u0327", "\u030a", "\u0308"] as const;
const NEUTRAL_NOTES = [
  "No gym this week",
  "Free on Sunday afternoon",
  "I'll paint the hallway, malgré tout",
  "It is cold, and the maltings hall is shut",
  "Pas de course jeudi",
] as const;

function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
}

function time(minutes: number): string {
  const text = (part: number) => String(part).padStart(2, "0");
  return `${text(Math.floor(minutes / 60))}:${text(minutes % 60)}`;
}

/** The same text to a reader who ignores letter case and accents. */
function disguise({ pick, chance }: Random, text: string): string {
  if (chance(0.5)) return text;
  const letters = [...text].map((letter) => {
    const cased = chance(0.3) ? letter.toUpperCase() : letter;
    return /[a-z]/.test(letter) && chance(0.2) ? cased + pick(MARKS) : cased;
  });
  return chance(0.7) ? letters.join("").normalize("NFC") : letters.join("");
}

function drawSport(random: Random): SessionSport {
  const { pick, chance } = random;
  if (random.sports !== undefined && chance(0.85)) return pick(random.sports);
  if (chance(0.12)) return named(disguise(random, pick(SPORT_NAMES)));
  return pick([run, run, run, gym, gym, gym, climb]);
}

/** How often this week does something unusual. Each week draws its own, so that quiet weeks reach the last rules. */
type Odds = {
  readonly overlap: number;
  readonly emptySlot: number;
  readonly misfit: number;
  readonly assume: number;
  readonly oddEdit: number;
  readonly badTarget: number;
  readonly explain: number;
  readonly dropKey: number;
};

function drawOdds({ pick }: Random): Odds {
  return {
    overlap: pick([0, 0.1, 0.5]),
    emptySlot: pick([0.05, 0.3, 0.6]),
    misfit: pick([0, 0, 0.1]),
    assume: pick([0, 0.3, 0.9]),
    oddEdit: pick([0, 0, 0.1]),
    badTarget: pick([0, 0.05, 0.4]),
    explain: pick([0, 0.4, 1]),
    dropKey: pick([0, 0, 0.8]),
  };
}

function drawSlot(random: Random, id: string, date: string): Slot {
  const { upTo, pick, chance } = random;
  const usualStart = chance(0.08) ? pick([0, 0, 1380, 1410, 30 * upTo(47)]) : 360 + 30 * upTo(26);
  const start = Math.min(usualStart + (chance(0.15) ? pick([1, 1, 5, 29]) : 0), 1438);
  const length = pick([45, 60, 60, 90, 90, 120, 180]);
  const sports = Array.from({ length: 1 + upTo(3) }, () => drawSport(random));
  const end = Math.min(start + length, 1439);
  return value(toSlot({ id, date, start: time(start), end: time(end), sports }));
}

function lengthOf(slot: Slot): number {
  const minutes = (text: string) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3));
  return minutes(slot.end) - minutes(slot.start);
}

const entered = { kind: "entered" } as const;

function drawSession(random: Random, odds: Odds, id: string, slot: Slot): WeekSession {
  const { upTo, pick, chance } = random;
  const isMisfit = chance(odds.misfit);
  const sport = isMisfit ? drawSport(random) : pick([slot.sports[0] ?? run, ...slot.sports]);
  const length = lengthOf(slot);
  const minutes = chance(0.5) ? length : isMisfit && chance(0.5) ? length + 1 : 1 + upTo(length);
  const planned = value(
    toPlannedSession({
      ...sport,
      id,
      userId,
      date: slot.date,
      sessionType: disguise(random, pick(TYPES)),
      tier: pick(TIERS),
      minutes,
      confirmation: entered,
    }),
  );
  const place = { ...planned, slotId: slot.id };
  return chance(0.2)
    ? { ...place, fixed: true, cantAttend: chance(0.6) }
    : { ...place, fixed: false };
}

/** One habit of rating per week, so that a type's average often lands near the threshold of 7. */
function drawRatings({ upTo, chance }: Random, usual: number) {
  const rating = () => {
    if (chance(0.3)) return undefined;
    return chance(0.05) ? 0 : Math.min(10, usual - 1 + upTo(3));
  };
  return { breathing: chance(0.5) ? rating() : undefined, legs: rating(), upperBody: rating() };
}

type LogFields = SessionSport & { date: string; sessionType: string; minutes: number };

function drawLogs(
  random: Random,
  plan: readonly WeekSession[],
  { monday, today }: { monday: string; today: number },
) {
  const { upTo, pick, chance } = random;
  const logged: LoggedSession[] = [];
  const earlierPlan: PlannedSession[] = [];
  const usual = pick([3, 6, 7, 7, 8, 8, 9]);
  const log = (fields: LogFields, plannedSessionId?: string) => {
    const id = `log-${logged.length}`;
    const ratings = drawRatings(random, usual);
    logged.push(
      value(toLoggedSession({ ...fields, id, userId, effort: 5, ratings, plannedSessionId })),
    );
  };
  for (const session of plan) {
    const offset = (Date.parse(session.date) - Date.parse(monday)) / DAY;
    if (!chance(offset < today ? 0.5 : offset === today ? 0.5 : 0.05)) continue;
    const isOnItsDay = offset <= today && chance(0.85);
    const date = isOnItsDay ? session.date : addDays(monday, today - upTo(today + 4));
    const most = chance(0.2) ? 900 : session.minutes + 60;
    const minutes = chance(0.6) ? session.minutes : 1 + upTo(most);
    const sessionType = chance(0.15) ? pick(TYPES) : session.sessionType;
    const sport = chance(0.05) ? drawSport(random) : session;
    log({ ...sport, date, sessionType, minutes }, session.id);
  }
  for (let count = pick([0, 0, 1, 2]); count > 0; count -= 1) {
    const date = addDays(monday, today - upTo(4));
    const sessionType = disguise(random, pick(TYPES));
    log({ ...drawSport(random), date, sessionType, minutes: 30 + upTo(60) });
  }
  for (let count = pick([0, 3, 8, 16, 30]); count > 0; count -= 1) {
    const fields = {
      ...drawSport(random),
      date: chance(0.1) ? addDays(monday, today - upTo(3)) : addDays(monday, -1 - upTo(60)),
      sessionType: disguise(random, pick(TYPES)),
      minutes: 60,
    };
    if (chance(0.3)) {
      // A plan that was deleted since leaves the log a link to nothing.
      log(fields, chance(0.2) ? `deleted-${count}` : undefined);
      continue;
    }
    const id = `earlier-${earlierPlan.length}`;
    const tier = pick(TIERS);
    earlierPlan.push(
      value(toPlannedSession({ ...fields, id, userId, tier, confirmation: entered })),
    );
    log(fields, id);
  }
  return { logged, earlierPlan };
}

function drawNote(random: Random): string | undefined {
  const { pick, chance } = random;
  if (chance(0.3)) return undefined;
  if (chance(0.05)) return pick(BLANKS);
  if (chance(0.75)) return pick(NEUTRAL_NOTES);
  const word = chance(0.8)
    ? pick(["pain", ...ENGLISH_HEALTH_WORDS, ...FRENCH_HEALTH_WORDS])
    : pick(["malaise", ...ENGLISH_EMERGENCY_WORDS, ...FRENCH_EMERGENCY_WORDS]);
  const spaced = word.replaceAll(" ", pick([" ", " ", "  ", "-", ", ", "\n", " 2 ", " x "]));
  const text = disguise(random, spaced);
  return pick([
    `Some ${text}, sorry`,
    text,
    `d'${text}.`,
    `L\u2019${text}!`,
    `_${text}_`,
    `x${text}`,
    `${text}x`,
    `${text}2`,
  ]);
}

/** A session that the note names, mostly in an empty slot that suits it. */
function drawNamedSession(
  random: Random,
  odds: Odds,
  { slots, plan, logged, earlierPlan }: ReplanRequest,
  index: number,
): NamedSession {
  const { pick, chance } = random;
  const isOdd = chance(odds.oddEdit);
  const taken = new Set<string>(plan.map((session) => session.slotId));
  const empty = slots.find((slot) => !taken.has(slot.id));
  const slot = empty !== undefined && !isOdd ? empty : pick([empty, ...slots]);
  const sport = (!isOdd && slot?.sports[0]) || drawSport(random);
  const known = logged.find((log) => log.sport === sport.sport);
  const planned = pick([undefined, ...plan, ...earlierPlan]);
  const isRepeated = isOdd && chance(0.5);
  const id = (isRepeated && planned?.id) || sessionId(`named-${isOdd ? 0 : index}`);
  const { sessionType, minutes } = value(
    toPlannedSession({
      ...sport,
      id,
      userId,
      date: MONDAYS[0],
      sessionType: known && chance(0.7) ? disguise(random, known.sessionType) : pick(TYPES),
      tier: "optional",
      minutes: known && chance(0.4) ? known.minutes : Math.min(45, slot ? lengthOf(slot) : 45),
      confirmation: entered,
    }),
  );
  const fromLogs = (["sessionType", "minutes"] as const).filter(() => chance(0.25));
  const at = slot && chance(0.9) ? slot.id : pick([slotId("added-0"), slotId("nowhere")]);
  return { ...sport, id, slotId: at, sessionType, minutes, fromLogs };
}

function drawAssumptions(random: Random, odds: Odds, request: ReplanRequest): Assumption[] {
  const { upTo, pick, chance } = random;
  if (!chance(request.note === undefined ? odds.assume / 4 : odds.assume)) return [];
  const slots = request.slots.map((slot) => slot.id);
  return Array.from({ length: 1 + upTo(4) }, (_, index): Assumption => {
    const planned = pick([sessionId("unknown"), ...request.plan.map((session) => session.id)]);
    // One slot comes up often, so that two assumptions meet on it.
    const [often = slotId("added-0")] = slots;
    const removed = pick([slotId("added-0"), slotId("added-1"), often, often, ...slots]);
    const [known] = request.slots;
    switch (upTo(6)) {
      case 0:
        return { kind: "give-up", sessionId: planned };
      case 1:
        return { kind: "remove-slot", slotId: removed };
      case 2:
        return {
          kind: "remove-slot",
          slotId: removed,
          sports: Array.from({ length: upTo(3) }, () => drawSport(random)),
        };
      case 3: {
        const day = pick([request.weekStart, ...request.plan.map((session) => session.date)]);
        return { kind: "order", date: day, first: pick(["strength", "endurance"]) };
      }
      case 4:
        return { kind: "add-session", session: drawNamedSession(random, odds, request, index) };
      default: {
        // The note may describe a slot that the template already has.
        if (known && chance(0.15)) return { kind: "add-slot", slot: known };
        const id = chance(0.6)
          ? `added-${index}`
          : pick(["added-0", "added-0", "added-1", ...slots]);
        return {
          kind: "add-slot",
          slot: drawSlot(random, id, addDays(request.weekStart, upTo(9) - 1)),
        };
      }
    }
  });
}

/**
 * Mostly the edits a sensible replanner would make, so that many proposals
 * reach the last group of rules, with a wrong one now and then.
 */
function drawEdits(
  random: Random,
  odds: Odds,
  request: ReplanRequest,
  assumptions: readonly Assumption[],
) {
  const { pick, chance } = random;
  const added = assumptions.flatMap((each) => (each.kind === "add-slot" ? [each.slot] : []));
  const slots = [...request.slots, ...added];
  const isDone = (session: WeekSession) =>
    request.logged.some((log) => log.plannedSessionId === session.id);
  const taken = new Set<string>(request.plan.map((session) => session.slotId));
  const reason = "Generated.";
  const edits: Edit[] = [];
  const suits = (session: WeekSession, slot: Slot) =>
    slot.date >= request.requestedOn &&
    lengthOf(slot) >= session.minutes &&
    slot.sports.some((sport) => sport.sport === session.sport);
  const goodSlots = (session: WeekSession) =>
    slots.filter((slot) => !taken.has(slot.id) && suits(session, slot));
  const place = (session: WeekSession, target: SlotId) => {
    taken.add(target);
    taken.delete(session.slotId);
    const kind = session.fixed !== chance(odds.oddEdit) ? "substitute" : "move";
    edits.push({ kind, sessionId: session.id, slotId: target, reason });
  };
  /** Empties a slot that suits a session, by a move of the session that holds it. */
  const makeRoom = (forSession: WeekSession) => {
    for (const session of request.plan) {
      const own = slots.find((slot) => slot.id === session.slotId);
      const [target] = goodSlots(session);
      const canMove = !session.fixed && !isDone(session) && own && suits(forSession, own);
      if (canMove && target && !edits.some((edit) => edit.sessionId === session.id)) {
        place(session, target.id);
        return;
      }
    }
  };
  const placeSomewhere = (session: WeekSession) => {
    if (goodSlots(session).length === 0 && chance(0.8)) makeRoom(session);
    const [first, ...rest] = goodSlots(session);
    const anywhere = pick([slotId("nowhere"), ...slots.map((slot) => slot.id)]);
    if (first && !chance(odds.badTarget)) place(session, pick([first, ...rest]).id);
    else if (chance(odds.badTarget)) place(session, anywhere);
  };
  for (const session of request.plan) {
    if (isDone(session) && !chance(odds.oddEdit)) continue;
    if (edits.some((edit) => edit.sessionId === session.id)) continue;
    const isMissed = session.date < request.requestedOn;
    const needsHelp = isMissed || (session.fixed && session.cantAttend);
    if (session.fixed && !session.cantAttend && !chance(0.1)) continue;
    if (session.tier === "key" && !needsHelp && chance(odds.dropKey)) {
      edits.push({ kind: "drop", sessionId: session.id, reason });
      taken.delete(session.slotId);
      continue;
    }
    if (!chance(needsHelp ? 0.7 : 0.25)) continue;
    if (chance(needsHelp ? 0.2 : 0.45)) {
      edits.push({ kind: "drop", sessionId: session.id, reason });
      taken.delete(session.slotId);
    } else {
      placeSomewhere(session);
    }
  }
  const stranger = request.earlierPlan[0]?.id ?? sessionId("unknown");
  if (chance(odds.oddEdit)) edits.push({ kind: "drop", sessionId: stranger, reason });
  if (chance(odds.oddEdit)) {
    const again = pick([stranger, ...request.plan.map((session) => session.id)]);
    const target = pick([slotId("nowhere"), ...slots.map((slot) => slot.id)]);
    edits.push({ kind: pick(["move", "substitute"]), sessionId: again, slotId: target, reason });
    if (chance(0.5)) edits.reverse();
  }
  return edits;
}

function drawExceptions(
  { chance, pick }: Random,
  odds: Odds,
  { plan }: ReplanRequest,
): Exception[] {
  // The last one names a session that the week does not have.
  const sessionIds = [...plan.map((session) => session.id), sessionId("unknown")];
  return sessionIds.flatMap((id) =>
    (["P1", "P2", "P3"] as const).flatMap((rule): Exception[] => {
      const why = chance(0.85) ? pick(REASONS) : pick(BLANKS);
      return chance(odds.explain) ? [{ rule, sessionId: id, why }] : [];
    }),
  );
}

function drawTightSlots({ upTo, pick }: Random, monday: string, today: number): Slot[] {
  const [missed, other] = pick([
    [gym, climb],
    [run, gym],
    [climb, run],
    [gym, run],
  ]);
  const ahead = Math.min(today, 5);
  const at = (id: string, day: number, start: string, end: string, ...sports: SessionSport[]) =>
    value(toSlot({ id, date: addDays(monday, day), start, end, sports }));
  return [
    at("slot-missed", upTo(Math.max(1, today)), "18:00", "19:00", missed),
    at("slot-shared", ahead, "18:00", "19:30", other, missed),
    at("slot-room", ahead + 1, "18:00", "20:00", other),
  ];
}

export type GeneratedWeek = { readonly request: ReplanRequest; readonly proposal: Proposal };

/** An invented week and a proposal for it. The same seed gives the same week. */
export function generateWeek(seed: number): GeneratedWeek {
  const random = randomFrom(seed);
  const { upTo, pick, chance } = random;
  const odds = drawOdds(random);
  if (chance(0.4)) random.sports = pick([[gym, run], [run], [run, climb], [named("padel"), run]]);
  const monday = pick(MONDAYS);
  const today = pick([0, 1, 2, 3, 4, 5, 6, 2, 3, 4]);
  // A quarter of the weeks start from a missed session whose only way back is
  // the slot of another one, which has somewhere else to go. P3 needs that.
  const slots = chance(0.25) ? drawTightSlots(random, monday, today) : [];
  for (let index = 1 + upTo(9); index > 0; index -= 1) {
    const slot = drawSlot(random, `slot-${index}`, addDays(monday, upTo(7)));
    const overlaps = slots.some(
      ({ date, start, end }) => date === slot.date && start < slot.end && slot.start < end,
    );
    if (!overlaps || chance(odds.overlap)) slots.push(slot);
  }
  const plan = slots.flatMap((slot, index) => {
    if (slot.id === "slot-room" || chance(odds.emptySlot)) return [];
    const first = drawSession(random, odds, `session-${index}`, slot);
    if (!chance(odds.overlap / 5)) return [first];
    return [first, drawSession(random, odds, `session-${index}-too`, slot)];
  });
  const note = drawNote(random);
  const { logged, earlierPlan } = drawLogs(random, plan, { monday, today });
  const request = value(
    toReplanRequest({
      weekStart: monday,
      requestedOn: addDays(monday, today),
      slots,
      plan,
      logged,
      earlierPlan,
      note,
      continuesPastEmergency: chance(0.7),
    }),
  );
  const assumptions = drawAssumptions(random, odds, request);
  const proposal: Proposal = {
    week: chance(0.3) ? "lighter" : "ordinary",
    assumptions,
    edits: drawEdits(random, odds, request, assumptions),
    exceptions: drawExceptions(random, odds, request),
    noteMentions: chance(0.06) ? pick(["health", "emergency"]) : "nothing",
  };
  return { request, proposal };
}
