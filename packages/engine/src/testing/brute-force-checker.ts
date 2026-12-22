import type { PlannedSessionId } from "../record/ids.ts";
import type { LoggedSession } from "../record/logged-session.ts";
import type { PlannedSession, Tier } from "../record/planned-session.ts";
import type { BodyAreaRatings } from "../record/ratings.ts";
import type { SessionSport } from "../record/sport.ts";
import type { Assumption, Proposal } from "../replan/proposal.ts";
import type { ReplanRequest, WeekSession } from "../replan/request.ts";
import type { Slot, SlotId } from "../replan/slot.ts";
import type { Break, Verdict } from "../replan/verdict.ts";

/**
 * A second reading of "How the engine reads the rules" in docs/RULES.md, to
 * compare with the engine on generated weeks. It is written from that text
 * alone and enumerates instead of being clever. Share no code with the engine:
 * a shared helper would hide a shared mistake.
 */
export function bruteForceVerdict(request: ReplanRequest, proposal: Proposal): Verdict {
  if (proposal.noteMentionsHealth || mentionsHealth(request.note ?? "")) {
    return { kind: "stopped", breaks: [{ rule: "L5", sessionIds: [] }] };
  }

  const week = readWeek(request, proposal);
  for (const group of [
    () => [...breaksOfL1(week), ...breaksOfL2(week)],
    () => [...breaksOfL3(week), ...breaksOfL4(week)],
  ]) {
    const breaks = group();
    if (breaks.length > 0) return { kind: "rejected", breaks };
  }

  const preferences = withoutRepeats([...breaksOfP1AndP2(week), ...breaksOfP3(week)]);
  const unexplained = preferences.filter((broken) => !isExplained(proposal, broken));
  if (unexplained.length > 0) return { kind: "rejected", breaks: unexplained };
  return { kind: "accepted", breaks: preferences };
}

// ---- L5 ----

const ENGLISH_WORDS =
  "ache, aches, aching, achy, backache, blister, blisters, bronchitis, bruise, bruised, a cold, concussion, cough, coughing, covid, cramp, cramping, cramps, diarrhea, diarrhoea, dislocated, dizziness, dizzy, fever, feverish, flu, food poisoning, fracture, fractured, headache, headaches, hurt, hurting, hurts, ill, illness, infected, infection, inflamed, inflammation, injured, injuries, injury, limp, limping, migraine, migraines, nausea, nauseous, numb, numbness, pain, painful, pains, shin splints, sick, sickness, sore, soreness, sprain, sprained, strain, strained, swelling, swollen, tear, tendinitis, tendinopathy, tendonitis, tingling, torn, unwell, virus, vomiting";
const FRENCH_WORDS =
  "ampoule, ampoules, angine, blesse, blessee, blessees, blesses, blessure, blessures, bronchite, claquage, commotion, contracture, contractures, courbature, courbatures, crampe, crampes, dechirure, diarrhee, douleur, douleurs, douloureuse, douloureuses, douloureux, elongation, enflamme, enrhume, enrhumee, entorse, fievre, foulure, gastro, gonfle, gonflee, grippe, grippee, hernie, lumbago, luxation, mal, malade, malades, maladie, maux, nausee, nausees, periostite, rhume, sciatique, souffrant, souffrante, souffre, tendinite, tendinites, tousse, toux, vertige, vertiges, vomi, vomis, vomissements";
const HEALTH_WORDS = [...ENGLISH_WORDS.split(", "), ...FRENCH_WORDS.split(", ")];

function mentionsHealth(note: string): boolean {
  const words = foldText(note)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== "");
  const text = ` ${words.join(" ")} `;
  return HEALTH_WORDS.some((word) => text.includes(` ${word} `));
}

/** Drops accents and letter case. */
function foldText(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function isBlank(text: string): boolean {
  return text.trim() === "";
}

// ---- The week before and the week after ----

type State = "done" | "given up" | "missed" | "ahead";

/** A session in a slot. `placed` tells an edit's doing from the plan's. */
type Seat = { readonly session: WeekSession; readonly slotId: SlotId; readonly placed: boolean };

type Week = {
  readonly request: ReplanRequest;
  readonly proposal: Proposal;
  /** Empty without a note, because there is nothing to take an assumption from. */
  readonly assumptions: readonly Assumption[];
  /** The template, then the added slots. An ID can occur more than once. */
  readonly slots: readonly Slot[];
  /** Monday to Sunday. */
  readonly days: readonly string[];
};

function readWeek(request: ReplanRequest, proposal: Proposal): Week {
  const assumptions = isBlank(request.note ?? "") ? [] : proposal.assumptions;
  const slots = [...request.slots];
  for (const assumption of assumptions) {
    if (assumption.kind === "add-slot") slots.push(assumption.slot);
  }
  const days: string[] = [];
  for (let day: string = request.weekStart; days.length < 7; day = dayAfter(day)) days.push(day);
  return { request, proposal, assumptions, slots, days };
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

function stateOf(week: Week, session: WeekSession): State {
  if (logOf(week, session) !== undefined) return "done";
  for (const assumption of week.assumptions) {
    if (assumption.kind === "give-up" && assumption.sessionId === session.id) return "given up";
  }
  return session.date < week.request.requestedOn ? "missed" : "ahead";
}

function logOf(week: Week, session: WeekSession): LoggedSession | undefined {
  return week.request.logged.find((logged) => logged.plannedSessionId === session.id);
}

function isMarkedCantAttend(session: WeekSession): boolean {
  return session.fixed && session.cantAttend;
}

function isEdited(week: Week, session: WeekSession): boolean {
  return week.proposal.edits.some((edit) => edit.sessionId === session.id);
}

/**
 * The one slot that an ID names. When the note reuses an ID, that is the slot
 * that had it first, so a session keeps the day and hours of its own slot even
 * when nothing with that ID is available any more.
 */
function slotNamed(week: Week, slotId: SlotId): Slot | undefined {
  return week.slots.find((slot) => slot.id === slotId);
}

function isAvailable(week: Week, slotId: SlotId): boolean {
  const named = week.slots.filter((slot) => slot.id === slotId);
  const [slot] = named;
  if (slot === undefined || named.length > 1) return false;
  for (const assumption of week.assumptions) {
    if (assumption.kind !== "remove-slot" || assumption.slotId !== slotId) continue;
    if (assumption.sports === undefined) return false;
  }
  return week.days.includes(slot.date) && slot.date >= week.request.requestedOn;
}

function listsSport(week: Week, slot: Slot, sport: SessionSport): boolean {
  for (const assumption of week.assumptions) {
    if (assumption.kind !== "remove-slot" || assumption.slotId !== slot.id) continue;
    if (assumption.sports?.some((taken) => isSameSport(taken, sport))) return false;
  }
  return slot.sports.some((listed) => isSameSport(listed, sport));
}

function isSameSport(one: SessionSport, other: SessionSport): boolean {
  return sportKey(one) === sportKey(other);
}

function sportKey(session: SessionSport): string {
  return session.sport === "other" ? `other: ${foldText(session.sportName)}` : session.sport;
}

/** Available, lists the sport, and is long enough. */
function fits(week: Week, slotId: SlotId, session: WeekSession): boolean {
  const slot = slotNamed(week, slotId);
  if (slot === undefined || !isAvailable(week, slotId)) return false;
  if (!listsSport(week, slot, session)) return false;
  let length = 0;
  for (let minute = minuteOfDay(slot.start); minute < minuteOfDay(slot.end); minute++) length++;
  return length >= session.minutes;
}

function minuteOfDay(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

function clash(week: Week, oneId: SlotId, otherId: SlotId): boolean {
  if (oneId === otherId) return true;
  const one = slotNamed(week, oneId);
  const other = slotNamed(week, otherId);
  if (one === undefined || other === undefined || one.date !== other.date) return false;
  const otherStart = minuteOfDay(other.start);
  const otherEnd = minuteOfDay(other.end);
  for (let minute = minuteOfDay(one.start); minute < minuteOfDay(one.end); minute++) {
    if (minute >= otherStart && minute < otherEnd) return true;
  }
  return false;
}

/** The sessions that held their slot before the edits. */
function holdersBefore(week: Week): WeekSession[] {
  return week.request.plan.filter((session) => {
    const state = stateOf(week, session);
    if (state === "done") return logOf(week, session)?.date === session.date;
    return state === "ahead";
  });
}

/** The sessions that still hold their slot under the proposal. */
function holdersAfter(week: Week): WeekSession[] {
  return holdersBefore(week).filter(
    (session) => stateOf(week, session) === "done" || !isEdited(week, session),
  );
}

function weekAfter(week: Week): Seat[] {
  const seats: Seat[] = [];
  for (const session of week.request.plan) {
    if (stateOf(week, session) !== "ahead") continue;
    if (isMarkedCantAttend(session) || isEdited(week, session)) continue;
    seats.push({ session, slotId: session.slotId, placed: false });
  }
  for (const edit of week.proposal.edits) {
    if (edit.kind === "drop") continue;
    const session = week.request.plan.find((planned) => planned.id === edit.sessionId);
    if (session !== undefined) seats.push({ session, slotId: edit.slotId, placed: true });
  }
  return seats;
}

// ---- The limits ----

function breaksOfL1(week: Week): Break[] {
  const { edits } = week.proposal;
  const broken = new Set<PlannedSessionId>();
  for (const [index, edit] of edits.entries()) {
    const session = week.request.plan.find((planned) => planned.id === edit.sessionId);
    const state = session === undefined ? undefined : stateOf(week, session);
    const isNamedAgain = edits.some(
      (other, otherIndex) => otherIndex !== index && other.sessionId === edit.sessionId,
    );
    if (
      state === undefined ||
      state === "done" ||
      isNamedAgain ||
      (state === "given up" && edit.kind !== "drop")
    ) {
      broken.add(edit.sessionId);
    }
  }
  return [...broken].map((id) => ({ rule: "L1", sessionIds: [id] }));
}

function breaksOfL2(week: Week): Break[] {
  const broken = new Set<PlannedSessionId>();
  for (const edit of week.proposal.edits) {
    const session = week.request.plan.find((planned) => planned.id === edit.sessionId);
    if (session === undefined) continue;
    if (edit.kind === "move" && session.fixed) broken.add(session.id);
    if (edit.kind === "substitute") {
      if (!isMarkedCantAttend(session)) broken.add(session.id);
      if (edit.slotId === session.slotId) broken.add(session.id);
    }
  }
  return [...broken].map((id) => ({ rule: "L2", sessionIds: [id] }));
}

function breaksOfL3(week: Week): Break[] {
  const seats = weekAfter(week);
  const holders = holdersAfter(week);
  const droppedAhead = droppedSessions(week).filter(
    (session) => stateOf(week, session) === "ahead",
  );
  const breaks: Break[] = [];
  for (const { session, slotId, placed } of seats) {
    let isBroken = !fits(week, slotId, session);
    for (const holder of holders) {
      if (holder.id !== session.id && clash(week, slotId, holder.slotId)) isBroken = true;
    }
    for (const seat of seats) {
      if (seat.session.id !== session.id && clash(week, slotId, seat.slotId)) isBroken = true;
    }
    for (const dropped of placed ? droppedAhead : []) {
      const mayTakeIt = session.tier === "key" && dropped.tier !== "key";
      if (!mayTakeIt && clash(week, slotId, dropped.slotId)) isBroken = true;
    }
    if (isBroken) breaks.push({ rule: "L3", sessionIds: [session.id] });
  }
  return breaks;
}

function breaksOfL4(week: Week): Break[] {
  const kept = weekAfter(week).map((seat) => seat.session);
  const breaks: Break[] = [];
  for (const session of droppedSessions(week)) {
    if (session.tier !== "key") continue;
    if (stateOf(week, session) !== "ahead" || isMarkedCantAttend(session)) continue;
    if (kept.some((other) => other.tier === "optional" && isSameSport(other, session))) {
      breaks.push({ rule: "L4", sessionIds: [session.id] });
    }
  }
  return breaks;
}

function droppedSessions(week: Week): WeekSession[] {
  return week.request.plan.filter((session) =>
    week.proposal.edits.some((edit) => edit.kind === "drop" && edit.sessionId === session.id),
  );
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
      if (pairBreaksP1(one, other)) breaks.push({ rule: "P1", sessionIds });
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
      sessionType: foldText(session.sessionType),
      tier: session.tier,
      startMinute: minuteOfDay(slot.start),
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
    sessionType: foldText(logged.sessionType),
    tier: carriedOut?.tier,
    startMinute: slot?.date === logged.date ? minuteOfDay(slot.start) : undefined,
    minutes: logged.minutes,
    ratings: logged.ratings,
  };
}

function pairBreaksP1(one: Bout, other: Bout): boolean {
  const gym = [one, other].find((bout) => bout.sport === "gym");
  const run = [one, other].find((bout) => bout.sport === "trail-running");
  if (gym === undefined || run === undefined || gym.date !== run.date) return false;
  if (gym.startMinute === undefined || run.startMinute === undefined) return true;

  const isGymFirst = gym.startMinute < run.startMinute;
  const minutesBetween = isGymFirst
    ? run.startMinute - (gym.startMinute + gym.minutes)
    : gym.startMinute - (run.startMinute + run.minutes);
  if (minutesBetween < 180 || minutesBetween > 360) return true;
  return isHigherTier(gym.tier, run.tier) && !isGymFirst;
}

function isHigherTier(one: Tier | undefined, other: Tier | undefined): boolean {
  if (one === undefined || other === undefined) return false;
  return TIERS_FROM_LOW_TO_HIGH.indexOf(one) > TIERS_FROM_LOW_TO_HIGH.indexOf(other);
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
    return sum / ratings.length >= HIGH;
  }
  return false;
}

function breaksOfP3(week: Week): Break[] {
  const holders = holdersBefore(week);
  const breaks: Break[] = [];
  for (const { session, placed } of weekAfter(week)) {
    if (!placed || session.tier === "key" || stateOf(week, session) !== "missed") continue;
    const hadFreeSlot = week.slots.some(
      (slot) =>
        fits(week, slot.id, session) &&
        !holders.some((holder) => clash(week, slot.id, holder.slotId)),
    );
    if (!hadFreeSlot) breaks.push({ rule: "P3", sessionIds: [session.id] });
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

/** A session can break a preference with two logged sessions. Both breaks then name only it. */
function withoutRepeats(breaks: readonly Break[]): Break[] {
  const byText = new Map<string, Break>();
  for (const broken of breaks) {
    byText.set(JSON.stringify([broken.rule, [...broken.sessionIds].sort()]), broken);
  }
  return [...byText.values()];
}
