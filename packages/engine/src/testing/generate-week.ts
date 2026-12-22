import {
  type Assumption,
  type Edit,
  ENGLISH_HEALTH_WORDS,
  type Exception,
  FRENCH_HEALTH_WORDS,
  type LoggedSession,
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
const monday = Date.UTC(2026, 2, 2);
const PADEL = [named("Padel"), named("pádel"), named("PÁDEL")] as const;
const SQUASH = named("Squash");
const TYPES = ["easy", "easy", "Séance tempo", "seance TEMPO"] as const;
const NEUTRAL_NOTES = [
  "No gym this week",
  "Free on Sunday afternoon",
  "I'll paint the hallway, malgré tout",
  "It is cold, and the maltings hall is shut",
  "Pas de course jeudi",
] as const;

function day(offset: number): string {
  return new Date(monday + offset * 86_400_000).toISOString().slice(0, 10);
}

function time(minutes: number): string {
  const text = (part: number) => String(part).padStart(2, "0");
  return `${text(Math.floor(minutes / 60))}:${text(minutes % 60)}`;
}

function drawSport({ pick, chance }: Random): SessionSport {
  if (chance(0.1)) return chance(0.7) ? pick(PADEL) : SQUASH;
  return pick([run, run, run, gym, gym, gym, climb]);
}

function drawSlot(random: Random, id: string, offset: number): Slot {
  const { upTo, pick, chance } = random;
  const start = 360 + 30 * upTo(26) + (chance(0.1) ? pick([1, 5, 29]) : 0);
  const length = pick([45, 60, 60, 90, 90, 120, 180]);
  const sports = Array.from({ length: 1 + upTo(3) }, () => drawSport(random));
  const end = Math.min(start + length, 1439);
  return value(toSlot({ id, date: day(offset), start: time(start), end: time(end), sports }));
}

function lengthOf(slot: Slot): number {
  const minutes = (text: string) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3));
  return minutes(slot.end) - minutes(slot.start);
}

const entered = { kind: "entered" } as const;

function drawSession(random: Random, id: string, slot: Slot): WeekSession {
  const { upTo, pick, chance } = random;
  const sport = chance(0.985) ? pick([slot.sports[0] ?? run, ...slot.sports]) : drawSport(random);
  const length = lengthOf(slot);
  const minutes = chance(0.5) ? length : chance(0.02) ? length + 1 : 20 + upTo(length - 19);
  const planned = value(
    toPlannedSession({
      ...sport,
      id,
      userId,
      date: slot.date,
      sessionType: pick(TYPES),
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
  const rating = () => (chance(0.3) ? undefined : Math.min(10, Math.max(0, usual - 1 + upTo(3))));
  return { breathing: chance(0.5) ? rating() : undefined, legs: rating(), upperBody: rating() };
}

function drawLogs(random: Random, plan: readonly WeekSession[], today: number) {
  const { upTo, pick, chance } = random;
  const logged: LoggedSession[] = [];
  const earlierPlan: PlannedSession[] = [];
  const usual = pick([3, 6, 7, 7, 8, 8, 9]);
  const log = (
    fields: SessionSport & { date: string; sessionType: string; minutes: number },
    plannedSessionId?: string,
  ) => {
    const id = `log-${logged.length}`;
    const ratings = drawRatings(random, usual);
    logged.push(
      value(toLoggedSession({ ...fields, id, userId, effort: 5, ratings, plannedSessionId })),
    );
  };
  for (const session of plan) {
    const offset = (Date.parse(session.date) - monday) / 86_400_000;
    const isDone = chance(offset < today ? 0.5 : offset === today ? 0.35 : 0.04);
    if (!isDone) continue;
    const date = offset <= today && chance(0.85) ? session.date : day(today - upTo(today + 1));
    const minutes = chance(0.7) ? session.minutes : session.minutes + upTo(60);
    log({ ...session, date, minutes }, session.id);
  }
  for (let count = upTo(3); count > 0 && chance(0.5); count -= 1) {
    const date = day(today - upTo(4));
    log({ ...drawSport(random), date, sessionType: pick(TYPES), minutes: 30 + upTo(60) });
  }
  for (let count = pick([0, 6, 14, 24]); count > 0; count -= 1) {
    const fields = {
      ...drawSport(random),
      date: day(-2 - upTo(60)),
      sessionType: pick(TYPES),
      minutes: 60,
    };
    if (chance(0.3)) {
      log(fields);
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
  if (chance(0.05)) return "  ";
  if (chance(0.95)) return pick(NEUTRAL_NOTES);
  const word = pick(["pain", ...ENGLISH_HEALTH_WORDS, ...FRENCH_HEALTH_WORDS]);
  return pick([`Some ${word}, sorry`, word.toUpperCase(), `d'${word}.`, `x${word}`, `${word}x`]);
}

function drawAssumptions(random: Random, request: ReplanRequest): Assumption[] {
  const { upTo, pick, chance } = random;
  if (!chance(request.note === undefined ? 0.1 : 0.45)) return [];
  const slots = request.slots.map((slot) => slot.id);
  return Array.from({ length: 1 + upTo(2) }, (_, index): Assumption => {
    const planned = pick([sessionId("unknown"), ...request.plan.map((session) => session.id)]);
    const removed = pick([slotId("added-0"), ...slots]);
    switch (upTo(4)) {
      case 0:
        return { kind: "give-up", sessionId: planned };
      case 1:
        return { kind: "remove-slot", slotId: removed };
      case 2:
        return { kind: "remove-slot", slotId: removed, sports: [drawSport(random)] };
      default: {
        const id = chance(0.85) ? `added-${index}` : pick(["added-0", ...slots]);
        return { kind: "add-slot", slot: drawSlot(random, id, upTo(9) - 1) };
      }
    }
  });
}

/**
 * Mostly the edits a sensible replanner would make, so that many proposals
 * reach the last group of rules, with a wrong one now and then.
 */
function drawEdits(random: Random, request: ReplanRequest, assumptions: readonly Assumption[]) {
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
    const kind = session.fixed === chance(0.95) ? "substitute" : "move";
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
    if (first && chance(0.93)) place(session, pick([first, ...rest]).id);
    else if (chance(0.4)) place(session, anywhere);
  };
  for (const session of request.plan) {
    if (isDone(session) && !chance(0.02)) continue;
    if (edits.some((edit) => edit.sessionId === session.id)) continue;
    const isMissed = session.date < request.requestedOn;
    const needsHelp = isMissed || (session.fixed && session.cantAttend);
    if (session.fixed && !session.cantAttend && !chance(0.1)) continue;
    if (!chance(needsHelp ? 0.7 : 0.25)) continue;
    if (chance(needsHelp ? 0.2 : 0.45)) {
      edits.push({ kind: "drop", sessionId: session.id, reason });
      taken.delete(session.slotId);
    } else {
      placeSomewhere(session);
    }
  }
  if (chance(0.03)) edits.push({ kind: "drop", sessionId: sessionId("unknown"), reason });
  const [repeated] = edits;
  if (repeated && chance(0.03)) edits.push(repeated);
  return edits;
}

function drawExceptions({ pick, chance }: Random, { plan }: ReplanRequest): Exception[] {
  if (chance(0.4)) return [];
  const share = pick([0.2, 1]);
  return plan.flatMap((session) =>
    (["P1", "P2", "P3"] as const).flatMap((rule): Exception[] => {
      const why = chance(0.95) ? "Generated." : " ";
      return chance(share) ? [{ rule, sessionId: session.id, why }] : [];
    }),
  );
}

export type GeneratedWeek = { readonly request: ReplanRequest; readonly proposal: Proposal };

/** An invented week and a proposal for it. The same seed gives the same week. */
export function generateWeek(seed: number): GeneratedWeek {
  const random = randomFrom(seed);
  const { upTo, chance } = random;
  const today = random.pick([0, 1, 2, 3, 4, 5, 6, 2, 3, 4]);
  const slots: Slot[] = [];
  for (let index = 3 + upTo(7); index > 0; index -= 1) {
    const slot = drawSlot(random, `slot-${index}`, upTo(7));
    const overlaps = slots.some(
      ({ date, start, end }) => date === slot.date && start < slot.end && slot.start < end,
    );
    if (!overlaps || chance(0.1)) slots.push(slot);
  }
  const emptySlots = random.pick([0.1, 0.35]);
  const plan = slots.flatMap((slot, index) => {
    if (chance(emptySlots)) return [];
    const first = drawSession(random, `session-${index}`, slot);
    return chance(0.01) ? [first, drawSession(random, `session-${index}-too`, slot)] : [first];
  });
  const note = drawNote(random);
  const { logged, earlierPlan } = drawLogs(random, plan, today);
  const request = value(
    toReplanRequest({
      weekStart: day(0),
      requestedOn: day(today),
      slots,
      plan,
      logged,
      earlierPlan,
      note,
    }),
  );
  const assumptions = drawAssumptions(random, request);
  const proposal = {
    assumptions,
    edits: drawEdits(random, request, assumptions),
    exceptions: drawExceptions(random, request),
    noteMentionsHealth: chance(0.02),
  };
  return { request, proposal };
}
