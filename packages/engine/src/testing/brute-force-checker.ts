import type { PlannedSessionId } from "../record/ids.ts";
import type { LoggedSession } from "../record/logged-session.ts";
import type { PlannedSession, Tier } from "../record/planned-session.ts";
import type { BodyAreaRatings } from "../record/ratings.ts";
import type { SessionSport, SessionType } from "../record/sport.ts";
import type { Minutes } from "../record/time.ts";
import type { Assumption, Edit, NamedSession, Proposal } from "../replan/proposal.ts";
import type { ReplanRequest, WeekSession } from "../replan/request.ts";
import type { Slot, SlotId } from "../replan/slot.ts";
import type { Break, LimitId, NoteMention, Verdict } from "../replan/verdict.ts";

/**
 * A second reading of "How the engine reads the rules" in docs/RULES.md, to
 * compare with the engine on generated weeks. It is written from that text
 * alone and enumerates instead of being clever. Share no code with the engine:
 * a shared helper would hide a shared mistake.
 */
export function bruteForceVerdict(request: ReplanRequest, proposal: Proposal): Verdict {
  const noteMentions = moreSerious(proposal.noteMentions, readNote(request.note ?? ""));
  if (noteMentions === "emergency" && request.continuesPastEmergency !== true) {
    return { kind: "withheld", noteMentions, breaks: [{ rule: "L5", sessionIds: [] }] };
  }

  const week = readWeek(request, proposal);
  for (const group of [
    () => [...breaksOfL1(week), ...breaksOfL2(week), ...breaksOfL5(week)],
    () => [...breaksOfL3(week), ...breaksOfL4(week)],
  ]) {
    const breaks = group();
    if (breaks.length > 0) return { kind: "rejected", noteMentions, breaks };
  }

  const preferences = [...breaksOfP1AndP2(week), ...breaksOfP3(week)];
  const unexplained = preferences.filter((broken) => !isExplained(proposal, broken));
  if (unexplained.length > 0) return { kind: "rejected", noteMentions, breaks: unexplained };
  return { kind: "accepted", noteMentions, breaks: preferences };
}

// ---- What the note mentions ----

const HEALTH_IN_ENGLISH =
  "ache, aches, aching, achy, backache, blister, blisters, bronchitis, bruise, bruised, a cold, concussion, cough, coughing, covid, cramp, cramping, cramps, diarrhea, diarrhoea, dislocated, dizziness, dizzy, fever, feverish, flu, food poisoning, fracture, fractured, headache, headaches, hurt, hurting, hurts, ill, illness, infected, infection, inflamed, inflammation, injured, injuries, injury, limp, limping, migraine, migraines, nausea, nauseous, numb, numbness, pain, painful, pains, shin splints, sick, sickness, sore, soreness, sprain, sprained, strain, strained, swelling, swollen, tear, tendinitis, tendinopathy, tendonitis, tingling, torn, unwell, virus, vomiting";
const HEALTH_IN_FRENCH =
  "ampoule, ampoules, angine, blesse, blessee, blessees, blesses, blessure, blessures, bronchite, claquage, commotion, contracture, contractures, courbature, courbatures, crampe, crampes, dechirure, diarrhee, douleur, douleurs, douloureuse, douloureuses, douloureux, elongation, enflamme, enrhume, enrhumee, entorse, fievre, foulure, gastro, gonfle, gonflee, grippe, grippee, hernie, lumbago, luxation, mal, malade, malades, maladie, maux, nausee, nausees, periostite, rhume, sciatique, souffrant, souffrante, souffre, tendinite, tendinites, tousse, toux, vertige, vertiges, vomi, vomis, vomissements";
const EMERGENCY_IN_ENGLISH =
  "cannot breathe, can t breathe, cant breathe, chest hurts, chest pain, chest pains, chest tightness, difficulty breathing, faint, fainted, fainting, heart attack, lost consciousness, pain in my chest, passed out, shortness of breath, tight chest, trouble breathing, unconscious";
const EMERGENCY_IN_FRENCH =
  "crise cardiaque, difficulte a respirer, difficultes a respirer, douleur a la poitrine, douleur thoracique, douleurs a la poitrine, douleurs thoraciques, evanoui, evanouie, evanouissement, infarctus, mal a la poitrine, mal a respirer, malaise, perdu connaissance, perte de connaissance";
const HEALTH = [...HEALTH_IN_ENGLISH.split(", "), ...HEALTH_IN_FRENCH.split(", ")];
const EMERGENCY = [...EMERGENCY_IN_ENGLISH.split(", "), ...EMERGENCY_IN_FRENCH.split(", ")];

function readNote(note: string): NoteMention {
  // An apostrophe parts two words, because the list writes "can't" as "can t".
  const words = fold(note)
    .replace(/\p{M}/gu, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== "");
  const text = ` ${words.join(" ")} `;
  if (EMERGENCY.some((phrase) => text.includes(` ${phrase} `))) return "emergency";
  if (HEALTH.some((phrase) => text.includes(` ${phrase} `))) return "health";
  return "nothing";
}

function moreSerious(one: NoteMention, other: NoteMention): NoteMention {
  if (one === "emergency" || other === "emergency") return "emergency";
  if (one === "health" || other === "health") return "health";
  return "nothing";
}

/** Drops accents and letter case. */
function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/gu, "");
}

function isBlank(text: string): boolean {
  return [...text].every(
    (each) => each.trim() === "" || /\p{White_Space}|\p{Default_Ignorable_Code_Point}/u.test(each),
  );
}

// ---- The week before the edits ----

type State = "done" | "given up" | "missed" | "ahead";

/** What the rules read of a session, planned or named by the note. */
type Session = SessionSport & {
  readonly id: PlannedSessionId;
  readonly sessionType: SessionType;
  readonly tier: Tier;
  readonly minutes: Minutes;
};

/** A session in a slot. `isPlaced` tells an edit or the note from the plan. */
type Seat = { readonly session: Session; readonly slotId: SlotId; readonly isPlaced: boolean };

/** The one slot that an ID names, as the note leaves it. */
type KnownSlot = {
  readonly id: SlotId;
  readonly date: string;
  readonly startMinute: number;
  readonly endMinute: number;
  readonly sports: readonly SessionSport[];
  readonly isAvailable: boolean;
};

type Week = {
  readonly request: ReplanRequest;
  readonly proposal: Proposal;
  /** Empty without a note, because there is nothing to take an assumption from. */
  readonly assumptions: readonly Assumption[];
  readonly slots: readonly KnownSlot[];
};

function readWeek(request: ReplanRequest, proposal: Proposal): Week {
  const assumptions = isBlank(request.note ?? "") ? [] : proposal.assumptions;
  return { request, proposal, assumptions, slots: readSlots(request, assumptions) };
}

function readSlots(request: ReplanRequest, assumptions: readonly Assumption[]): KnownSlot[] {
  const all: Slot[] = [...request.slots];
  for (const assumption of assumptions) {
    if (assumption.kind === "add-slot") all.push(assumption.slot);
    if (assumption.kind === "add-session" && assumption.slot !== undefined) {
      all.push(assumption.slot);
    }
  }
  const weekDays: string[] = [];
  let day: string = request.weekStart;
  for (let count = 0; count < 7; count++) {
    weekDays.push(day);
    day = dayAfter(day);
  }

  const known: KnownSlot[] = [];
  for (const slot of all) {
    if (known.some((earlier) => earlier.id === slot.id)) continue;
    let isAvailable = weekDays.includes(slot.date) && slot.date >= request.requestedOn;
    if (all.filter((other) => other.id === slot.id).length > 1) isAvailable = false;
    for (const session of request.plan) {
      if (session.slotId !== slot.id) continue;
      if (isSkipped(request, assumptions, session)) isAvailable = false;
    }
    let sports = slot.sports;
    for (const assumption of assumptions) {
      if (assumption.kind !== "remove-slot" || assumption.slotId !== slot.id) continue;
      const taken = assumption.sports;
      if (taken === undefined) isAvailable = false;
      else sports = sports.filter((sport) => !taken.some((other) => isSameSport(other, sport)));
    }
    known.push({
      id: slot.id,
      date: slot.date,
      startMinute: minuteOfDay(slot.start),
      endMinute: minuteOfDay(slot.end),
      sports,
      isAvailable,
    });
  }
  return known;
}

/** Whether the note says so of a session of today that is not done. It may be given up too. */
function isSkipped(
  request: ReplanRequest,
  assumptions: readonly Assumption[],
  session: WeekSession,
): boolean {
  if (session.date !== request.requestedOn || isDone(request, session)) return false;
  return assumptions.some(
    (assumption) => assumption.kind === "skip" && assumption.sessionId === session.id,
  );
}

function isDone(request: ReplanRequest, session: WeekSession): boolean {
  return request.logged.some((logged) => logged.plannedSessionId === session.id);
}

function dayAfter(date: string): string {
  const [year = 0, month = 0, day = 0] = date.split("-").map(Number);
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const monthLengths = [31, isLeap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (day < (monthLengths[month - 1] ?? 0)) return writeDate(year, month, day + 1);
  return month < 12 ? writeDate(year, month + 1, 1) : writeDate(year + 1, 1, 1);
}

function writeDate(year: number, month: number, day: number): string {
  const two = (part: number) => String(part).padStart(2, "0");
  return `${String(year).padStart(4, "0")}-${two(month)}-${two(day)}`;
}

function minuteOfDay(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

function slotNamed(week: Week, slotId: SlotId): KnownSlot | undefined {
  return week.slots.find((slot) => slot.id === slotId);
}

function clash(week: Week, oneId: SlotId, otherId: SlotId): boolean {
  if (oneId === otherId) return true;
  const one = slotNamed(week, oneId);
  const other = slotNamed(week, otherId);
  if (one === undefined || other === undefined || one.date !== other.date) return false;
  for (let minute = one.startMinute; minute < one.endMinute; minute++) {
    if (minute >= other.startMinute && minute < other.endMinute) return true;
  }
  return false;
}

/** Whether the slot lists the sport and is long enough. */
function fits(slot: KnownSlot, session: Session): boolean {
  if (!slot.sports.some((sport) => isSameSport(sport, session))) return false;
  return slot.endMinute - slot.startMinute >= session.minutes;
}

function isSameSport(one: SessionSport, other: SessionSport): boolean {
  return sportKey(one) === sportKey(other);
}

function sportKey(session: SessionSport): string {
  return session.sport === "other" ? `other: ${fold(session.sportName)}` : session.sport;
}

function planned(week: Week, id: PlannedSessionId): WeekSession | undefined {
  return week.request.plan.find((session) => session.id === id);
}

function namedSessions(week: Week): NamedSession[] {
  return week.assumptions.flatMap((assumption) =>
    assumption.kind === "add-session" ? [assumption.session] : [],
  );
}

function namedSeats(week: Week): Seat[] {
  return namedSessions(week).map((named) => ({
    session: { ...named, tier: "optional" },
    slotId: named.slotId,
    isPlaced: true,
  }));
}

function stateOf(week: Week, session: WeekSession): State {
  if (isDone(week.request, session)) return "done";
  for (const assumption of week.assumptions) {
    if (assumption.kind === "give-up" && assumption.sessionId === session.id) return "given up";
  }
  if (session.date < week.request.requestedOn) return "missed";
  return isSkipped(week.request, week.assumptions, session) ? "missed" : "ahead";
}

/** The mark counts only on a fixed session, and no longer once the session is done. */
function isMarkedCantAttend(week: Week, session: WeekSession): boolean {
  return session.fixed && session.cantAttend && stateOf(week, session) !== "done";
}

/** Whether the session has a slot to lose: it is ahead, and the user can attend it. */
function isAheadAndAttended(week: Week, session: WeekSession): boolean {
  return stateOf(week, session) === "ahead" && !isMarkedCantAttend(week, session);
}

/** Whether a session can still take place, as L4 defines it. L1 asks the same. */
function canStillTakePlace(week: Week, session: WeekSession): boolean {
  if (!isAheadAndAttended(week, session)) return false;
  for (const slot of week.slots) {
    if (session.fixed && slot.id !== session.slotId) continue;
    if (slot.isAvailable && fits(slot, session)) return true;
  }
  return false;
}

function editsOf(week: Week, id: PlannedSessionId): Edit[] {
  return week.proposal.edits.filter((edit) => edit.sessionId === id);
}

function isDropped(week: Week, id: PlannedSessionId): boolean {
  return editsOf(week, id).some((edit) => edit.kind === "drop");
}

function seatInPlan(session: WeekSession): Seat {
  return { session, slotId: session.slotId, isPlaced: false };
}

/** Done sessions that were logged on the day of their slot, so that the slot is used up. */
function doneSeats(week: Week): Seat[] {
  return week.request.plan
    .filter((session) =>
      week.request.logged.some(
        (logged) =>
          logged.plannedSessionId === session.id &&
          logged.date === slotNamed(week, session.slotId)?.date,
      ),
    )
    .map(seatInPlan);
}

/** Who holds which slot when no edit has been made yet. */
function holdersBefore(week: Week): Seat[] {
  const ahead = week.request.plan.filter((session) => isAheadAndAttended(week, session));
  return [...ahead.map(seatInPlan), ...doneSeats(week), ...namedSeats(week)];
}

function isFree(week: Week, slot: KnownSlot): boolean {
  return (
    slot.isAvailable && !holdersBefore(week).some((holder) => clash(week, slot.id, holder.slotId))
  );
}

// ---- The week after the edits ----

function weekAfter(week: Week): Seat[] {
  const seats: Seat[] = [];
  for (const session of week.request.plan) {
    if (!isAheadAndAttended(week, session)) continue;
    if (editsOf(week, session.id).length === 0) seats.push(seatInPlan(session));
  }
  for (const edit of week.proposal.edits) {
    if (edit.kind === "drop") continue;
    const session = planned(week, edit.sessionId);
    if (session !== undefined) seats.push({ session, slotId: edit.slotId, isPlaced: true });
  }
  return [...seats, ...namedSeats(week)];
}

// ---- The limits ----

function onePerSession(rule: LimitId, ids: readonly PlannedSessionId[]): Break[] {
  return [...new Set(ids)].map((id) => ({ rule, sessionIds: [id] }));
}

function breaksOfL1(week: Week): Break[] {
  const broken: PlannedSessionId[] = [];
  for (const edit of week.proposal.edits) {
    const session = planned(week, edit.sessionId);
    const state = session === undefined ? undefined : stateOf(week, session);
    if (state === undefined || state === "done") broken.push(edit.sessionId);
    if (state === "given up" && edit.kind !== "drop") broken.push(edit.sessionId);
    if (editsOf(week, edit.sessionId).length > 1) broken.push(edit.sessionId);
  }

  const { plan, earlierPlan, logged } = week.request;
  const named = namedSessions(week);
  for (const [index, session] of named.entries()) {
    const isPlanned = [...plan, ...earlierPlan].some((other) => other.id === session.id);
    const isRepeated = named.filter((other) => other.id === session.id).length > 1;
    if (isPlanned || isRepeated) broken.push(session.id);

    const ofSport = logged.filter((past) => isSameSport(past, session));
    const isTypeLogged = ofSport.some(
      (past) => fold(past.sessionType) === fold(session.sessionType),
    );
    const isLengthLogged = ofSport.some((past) => past.minutes === session.minutes);
    if (session.fromLogs.includes("sessionType") && !isTypeLogged) broken.push(session.id);
    if (session.fromLogs.includes("minutes") && !isLengthLogged) broken.push(session.id);

    const others = named.filter((_, otherIndex) => otherIndex !== index);
    if (hasSessionThatDay(week, session, others)) broken.push(session.id);
  }
  return onePerSession("L1", broken);
}

/** Whether the week already has a session of the sport on the day of the added session's slot. */
function hasSessionThatDay(
  week: Week,
  added: NamedSession,
  othersAdded: readonly NamedSession[],
): boolean {
  const date = slotNamed(week, added.slotId)?.date;
  if (date === undefined) return false;

  const { plan, earlierPlan, logged } = week.request;
  for (const session of plan) {
    if (session.date !== date || !isSameSport(session, added)) continue;
    if (canStillTakePlace(week, session)) return true;
  }
  for (const session of logged) {
    if (session.date !== date || !isSameSport(session, added)) continue;
    if ([...plan, ...earlierPlan].some((other) => other.id === session.plannedSessionId)) {
      return true;
    }
  }
  return othersAdded.some(
    (other) => slotNamed(week, other.slotId)?.date === date && isSameSport(other, added),
  );
}

function breaksOfL2(week: Week): Break[] {
  const broken: PlannedSessionId[] = [];
  for (const edit of week.proposal.edits) {
    const session = planned(week, edit.sessionId);
    if (edit.kind === "move" && session?.fixed === true) broken.push(edit.sessionId);
    if (edit.kind === "substitute") {
      if (session === undefined || !isMarkedCantAttend(week, session)) {
        broken.push(edit.sessionId);
      } else if (!isFreeForAlternative(week, session, edit.slotId)) {
        broken.push(edit.sessionId);
      }
    }
  }
  return onePerSession("L2", broken);
}

function isFreeForAlternative(week: Week, session: WeekSession, slotId: SlotId): boolean {
  const slot = slotNamed(week, slotId);
  if (slot === undefined || !slot.isAvailable) return false;
  if (clash(week, slotId, session.slotId)) return false;
  if (isFree(week, slot)) return true;
  if (session.tier !== "key") return false;

  // A drop counts even when L1 refuses it, as for a done session or one that the note adds.
  for (const holder of holdersBefore(week)) {
    if (!clash(week, slotId, holder.slotId)) continue;
    if (holder.session.tier === "key" || !isDropped(week, holder.session.id)) return false;
  }
  return true;
}

function breaksOfL3(week: Week): Break[] {
  const seats = weekAfter(week);
  // A session that holds its slot after the edits is in the week after, or it is done.
  const holders = [...seats, ...doneSeats(week)];
  const heldUntilDropped = week.request.plan.filter(
    (session) => isAheadAndAttended(week, session) && isDropped(week, session.id),
  );
  const broken: PlannedSessionId[] = [];
  for (const { session, slotId, isPlaced } of seats) {
    const slot = slotNamed(week, slotId);
    if (slot === undefined || !slot.isAvailable || !fits(slot, session)) broken.push(session.id);
    for (const other of holders) {
      if (other.session.id === session.id) continue;
      if (clash(week, slotId, other.slotId)) broken.push(session.id);
    }
    if (!isPlaced) continue;
    for (const dropped of heldUntilDropped) {
      if (session.tier === "key" && dropped.tier !== "key") continue;
      if (clash(week, slotId, dropped.slotId)) broken.push(session.id);
    }
  }
  return onePerSession("L3", broken);
}

function breaksOfL4(week: Week): Break[] {
  const keptOptional = weekAfter(week)
    .map((seat) => seat.session)
    .filter((session) => session.tier === "optional");
  const broken: PlannedSessionId[] = [];
  for (const session of week.request.plan) {
    if (session.tier !== "key" || !isDropped(week, session.id)) continue;
    if (!canStillTakePlace(week, session)) continue;
    if (keptOptional.some((kept) => isSameSport(kept, session))) broken.push(session.id);
  }
  return onePerSession("L4", broken);
}

function breaksOfL5(week: Week): Break[] {
  if (week.proposal.week !== "lighter") return [];
  const broken = namedSessions(week).map((session) => session.id);
  for (const edit of week.proposal.edits) {
    if (edit.kind === "substitute") broken.push(edit.sessionId);
    if (edit.kind !== "move") continue;
    const session = planned(week, edit.sessionId);
    const slot = slotNamed(week, edit.slotId);
    if (session === undefined || slot === undefined) continue;
    if (slot.date <= session.date) broken.push(edit.sessionId);
  }
  return onePerSession("L5", broken);
}

// ---- The preferences ----

const AREAS = ["breathing", "legs", "upperBody"] as const;
const HIGH = 7;
const ENOUGH_RATINGS = 3;
const TIERS_FROM_LOW_TO_HIGH: readonly Tier[] = ["optional", "supporting", "key"];

/** A session as P1 and P2 see it: one of the week after, or one that was logged. */
type Bout = {
  /** Only for a session in the week after, because a break names no other. */
  readonly id: PlannedSessionId | undefined;
  readonly date: string;
  readonly nextDate: string;
  readonly sport: string;
  readonly sessionType: string;
  readonly tier: Tier | undefined;
  readonly startMinute: number | undefined;
  readonly minutes: number;
  /** Empty for a session in the week after, which has only expected ratings. */
  readonly ratings: BodyAreaRatings;
};

function breaksOfP1AndP2(week: Week): Break[] {
  const logged = week.request.logged.map((session) => loggedBout(week, session));
  const bouts = [...weekAfter(week).flatMap((seat) => boutAfter(week, seat)), ...logged];
  const breaks: Break[] = [];
  for (const [index, one] of bouts.entries()) {
    for (const other of bouts.slice(index + 1)) {
      const sessionIds = [one.id, other.id].filter((id) => id !== undefined);
      if (sessionIds.length === 0) continue;
      if (pairBreaksP1(week, one, other)) breaks.push({ rule: "P1", sessionIds });
      if (pairBreaksP2(one, other, logged)) breaks.push({ rule: "P2", sessionIds });
    }
  }
  return breaks;
}

function boutAfter(week: Week, { session, slotId }: Seat): Bout[] {
  const slot = slotNamed(week, slotId);
  if (slot === undefined) return [];
  return [
    {
      id: session.id,
      date: slot.date,
      nextDate: dayAfter(slot.date),
      sport: sportKey(session),
      sessionType: fold(session.sessionType),
      tier: session.tier,
      startMinute: slot.startMinute,
      minutes: session.minutes,
      ratings: {},
    },
  ];
}

function loggedBout(week: Week, logged: LoggedSession): Bout {
  const { plan, earlierPlan } = week.request;
  const inWeek = plan.find((session) => session.id === logged.plannedSessionId);
  const carriedOut: PlannedSession | undefined =
    inWeek ?? earlierPlan.find((session) => session.id === logged.plannedSessionId);
  const slot = inWeek === undefined ? undefined : slotNamed(week, inWeek.slotId);
  return {
    id: undefined,
    date: logged.date,
    nextDate: dayAfter(logged.date),
    sport: sportKey(logged),
    sessionType: fold(logged.sessionType),
    tier: carriedOut?.tier,
    startMinute: slot?.date === logged.date ? slot.startMinute : undefined,
    minutes: logged.minutes,
    ratings: logged.ratings,
  };
}

function pairBreaksP1(week: Week, one: Bout, other: Bout): boolean {
  const gym = [one, other].find((bout) => bout.sport === "gym");
  const run = [one, other].find((bout) => bout.sport === "trail-running");
  if (gym === undefined || run === undefined || gym.date !== run.date) return false;
  if (gym.startMinute === undefined || run.startMinute === undefined) return true;

  const isGymFirst = gym.startMinute < run.startMinute;
  const minutesBetween = isGymFirst
    ? run.startMinute - (gym.startMinute + gym.minutes)
    : gym.startMinute - (run.startMinute + run.minutes);
  if (minutesBetween < 180 || minutesBetween > 360) return true;

  let isOrderAsked = false;
  for (const assumption of week.assumptions) {
    if (assumption.kind !== "order" || assumption.date !== gym.date) continue;
    isOrderAsked = true;
    if ((assumption.first === "strength") !== isGymFirst) return true;
  }
  if (isOrderAsked) return false;
  return isGymFirst ? isLowerTier(gym.tier, run.tier) : isLowerTier(run.tier, gym.tier);
}

function isLowerTier(one: Tier | undefined, other: Tier | undefined): boolean {
  if (one === undefined || other === undefined) return false;
  return TIERS_FROM_LOW_TO_HIGH.indexOf(one) < TIERS_FROM_LOW_TO_HIGH.indexOf(other);
}

function pairBreaksP2(one: Bout, other: Bout, logged: readonly Bout[]): boolean {
  if (one.nextDate !== other.date && other.nextDate !== one.date) return false;
  return AREAS.some((area) => ratesHigh(one, area, logged) && ratesHigh(other, area, logged));
}

function ratesHigh(bout: Bout, area: keyof BodyAreaRatings, logged: readonly Bout[]): boolean {
  const own = bout.ratings[area];
  if (own !== undefined) return own >= HIGH;

  const ofSport = logged.filter((past) => past.sport === bout.sport);
  const ofType = ofSport.filter((past) => past.sessionType === bout.sessionType);
  const ofTier = ofSport.filter((past) => past.tier !== undefined && past.tier === bout.tier);
  for (const history of [ofType, ofTier]) {
    const ratings = history
      .map((past) => past.ratings[area])
      .filter((rating) => rating !== undefined);
    if (ratings.length < ENOUGH_RATINGS) continue;
    let sum = 0;
    for (const rating of ratings) sum += rating;
    return sum >= HIGH * ratings.length;
  }
  return false;
}

function breaksOfP3(week: Week): Break[] {
  const breaks: Break[] = [];
  for (const edit of week.proposal.edits) {
    const session = planned(week, edit.sessionId);
    if (edit.kind !== "move" || session === undefined) continue;
    if (session.tier === "key" || stateOf(week, session) !== "missed") continue;
    if (!week.slots.some((slot) => isFree(week, slot) && fits(slot, session))) {
      breaks.push({ rule: "P3", sessionIds: [session.id] });
    }
  }
  return breaks;
}

function isExplained(proposal: Proposal, broken: Break): boolean {
  return proposal.exceptions.some(
    (exception) =>
      exception.rule === broken.rule &&
      broken.sessionIds.includes(exception.sessionId) &&
      !isBlank(exception.why),
  );
}
