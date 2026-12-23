import {
  type Assumption,
  type CalendarDate,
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
  readonly shuffled: <T>(list: readonly T[]) => T[];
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
    shuffled: (list) =>
      list
        .map((item) => ({ item, at: next() }))
        .sort((a, b) => a.at - b.at)
        .map(({ item }) => item),
  };
}

/**
 * How often this week does something unusual. Each week draws its own, so that
 * quiet weeks reach the last rules.
 */
function drawOdds({ pick, chance }: Random) {
  return {
    overlap: pick([0, 0.1, 0.5]),
    emptySlot: pick([0.05, 0.3, 0.6]),
    misfit: pick([0, 0, 0.1]),
    assume: pick([0, 0.3, 0.9]),
    oddEdit: pick([0, 0, 0.1]),
    badTarget: pick([0, 0.05, 0.4]),
    explain: pick([0, 0.4, 1]),
    dropKey: pick([0, 0, 0.8]),
    isCrowded: chance(0.05),
    disguise: pick([0, 0.5]),
    edit: pick([0.25, 0.25, 0.7]),
  };
}

/** What stays the same for all the draws of one week. */
type Setting = {
  readonly random: Random;
  readonly odds: ReturnType<typeof drawOdds>;
  readonly monday: string;
  readonly today: string;
  /** All slots on two days, often at the same time, so that many rules meet on a few sessions. */
  readonly isDense: boolean;
  /** The few sports of the week, so that sessions often share one. Empty for any sport. */
  readonly sports: readonly SessionSport[];
  readonly types: (typeof TYPE_SETS)[number];
  readonly names: (typeof NAME_SETS)[number];
  /** The habit of rating, so that an average often lands near the threshold of 7. */
  readonly usualRating: number;
};

const DAY = 86_400_000;
const userId = "invented-user";
const reason = "Generated.";
const entered = { kind: "entered" } as const;

const MONDAYS = [
  "2026-03-02",
  // These hold the end of a month, of a year, and of a February with 29 days and one without.
  "2026-03-30",
  "2026-12-28",
  "2028-02-28",
  // A century year has 29 February only when 400 divides it.
  "2000-02-28",
  "2100-03-01",
  // The first Monday after a year of 53 weeks, and after one of 52.
  "2027-01-04",
  "2028-01-03",
  "2027-02-22",
  // The clocks change in Europe on the Sunday of the first week, and before the Monday of the second.
  "2026-03-23",
  "2026-10-26",
] as const;

// Each week uses one of these sets. The labels of a set look alike, and only
// letter case and accents make two spellings the same label.
const TYPE_SETS = [
  ["easy"],
  ["easy", "seance tempo"],
  ["easy", "easy hills"],
  ["easy hills", "hills"],
  ["hill-repeats", "hill repeats"],
  ["interval", "intervals"],
  ["zone 1", "zone 10"],
  ["vo\u2082 max", "vo2 max"],
  ["debutant\u00b7e", "debutante"],
  ["s\u00f8vn", "sovn"],
  ["\ufb01t", "fit"],
  ["l'arret", "larret"],
  ["easy", "e\u0430sy"],
  ["easy", "easy (z2)"],
  ["pain cave", "chest day"],
  ["gym", "bouldering"],
  ["trail running", "padel"],
  ["zone 1", "zone 01"],
  ["\u0131l\u0131k", "ilik"],
  ["\u03bf\u03b4\u03cc\u03c2", "\u03bf\u03b4\u03cc\u03c3"],
  ["\u017fet", "set"],
  ["c\u0153ur", "coeur"],
  ["\u00e6ble", "aeble"],
  ["\u0142uk", "luk"],
  ["l'effort", "l\u2019effort"],
  ["run - easy", "run \u2013 easy"],
  ["hill_repeats", "hill repeats"],
  ["v.o2", "vo2"],
  ["tempo run", "run tempo"],
  ["the long run", "long run"],
  ["run & lift", "run and lift"],
  ["hike", "hiking"],
  ["water polo", "waterpolo"],
  ["e-bike", "ebike"],
  ["\uff25asy", "easy"],
] as const;
const NAME_SETS = [
  ["padel"],
  ["padel", "squash"],
  ["padel", "padel tennis"],
  ["fu\u00dfball", "fussball"],
  ["gym\u0301", "bouldering\u0301"],
  ["ju-jitsu", "ju jitsu"],
  ["ju-jitsu", "jujitsu"],
  ["water polo", "waterpolo"],
] as const;
const MARKS = ["\u0301", "\u0327", "\u030a", "\u0308", "\u064e", "\u20dd"] as const;
const BLANKS = ["", " ", "\n\t", "\u00a0", "\u3000"] as const;
const REASONS = [
  reason,
  "-",
  "n/a",
  "none",
  "Sore legs, some pain",
  "Chest pain",
  "\u0423\u0441\u0442\u0430\u043b",
  "\u2026",
  "0",
] as const;

const WORDS = [
  ...ENGLISH_HEALTH_WORDS,
  ...FRENCH_HEALTH_WORDS,
  ...ENGLISH_EMERGENCY_WORDS,
  ...FRENCH_EMERGENCY_WORDS,
];
const FRAGMENTS = [
  ...new Set(
    WORDS.filter((word) => word.includes(" "))
      .join(" ")
      .split(" "),
  ),
];
const PLAIN = [
  ...["no", "not", "never", "without", "free", "pas", "sans", "aucune", "plus", "un peu"],
  ...["gym", "this", "week", "paint", "hills", "malgr\u00e9", "I'll", "8", "\u{1f642}"],
];
const SEPARATORS = [
  ...[" ", " ", " ", " ", " ", " ", "  ", "\t", "\n", "\r\n", "-", ", ", ". ", "' ", "\u2019"],
  ...[
    ",",
    ".",
    "/",
    ":",
    "+",
    "_",
    "\u2026",
    "\u{1f912}",
    " 2 ",
    "",
    " < ",
    " > ",
    "-\n",
    "\u00ad",
    "\u200b",
  ],
] as const;

const knownDays = new Map<string, string>();

/** Remembers its answers, because the same few dates come up in every week. */
function addDays(date: string, days: number): string {
  const key = `${date} ${days}`;
  const known = knownDays.get(key);
  if (known !== undefined) return known;
  const day = new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
  knownDays.set(key, day);
  return day;
}

function time(minutes: number): string {
  const text = (part: number) => String(part).padStart(2, "0");
  return `${text(Math.floor(minutes / 60))}:${text(minutes % 60)}`;
}

function lengthOf(slot: Slot): number {
  const minutes = (text: string) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3));
  return minutes(slot.end) - minutes(slot.start);
}

/** The same text to a reader who ignores letter case and accents. */
function disguise({ random, odds }: Setting, text: string): string {
  const { pick, chance } = random;
  if (!chance(odds.disguise)) return text;
  const letters = [...text].map((letter) => {
    const cased = letter !== "\u00df" && chance(0.3) ? letter.toUpperCase() : letter;
    return /[a-z]/.test(letter) && chance(0.2) ? cased + pick(MARKS) : cased;
  });
  return chance(0.7) ? letters.join("").normalize("NFC") : letters.join("");
}

function drawSport(setting: Setting): SessionSport {
  const { random, sports } = setting;
  const { pick, chance } = random;
  const [usual, ...others] = sports;
  if (usual !== undefined && chance(0.85)) return pick([usual, ...others]);
  if (chance(0.15)) return named(disguise(setting, pick<string>(setting.names)));
  return pick([run, run, run, gym, gym, gym, climb]);
}

function drawType(setting: Setting): string {
  return disguise(setting, setting.random.pick<string>(setting.types));
}

function drawSlot(setting: Setting, id: string, date: string): Slot {
  const { upTo, pick, chance } = setting.random;
  const usualStart = chance(0.08) ? pick([0, 0, 1380, 1410, 30 * upTo(47)]) : 360 + 30 * upTo(26);
  const start = Math.min(usualStart + (chance(0.15) ? pick([1, 1, 5, 29]) : 0), 1438);
  const end = Math.min(
    start + pick([45, 60, 60, 90, 90, 120, 180, chance(0.3) ? 15 : 60, chance(0.5) ? 300 : 600]),
    1439,
  );
  const sports = Array.from({ length: 1 + upTo(3) }, () => drawSport(setting));
  return value(toSlot({ id, date, start: time(start), end: time(end), sports }));
}

/**
 * Slots for a missed session whose only way back is the slot of another one,
 * which has somewhere else to go. P3 needs that. The last slot would also do,
 * until something in the note or the plan takes it.
 */
function drawTightSlots({ random, monday, today }: Setting): Slot[] {
  const { upTo, pick } = random;
  const [missed, other] = pick([
    [gym, climb],
    [run, gym],
    [climb, run],
    [gym, run],
  ]);
  const past = (Date.parse(today) - Date.parse(monday)) / DAY;
  const ahead = Math.min(past, 5);
  const at = (id: string, day: number, start: string, end: string, ...sports: SessionSport[]) =>
    value(toSlot({ id, date: addDays(monday, day), start, end, sports }));
  return [
    at("slot-missed", upTo(Math.max(1, past)), "18:00", "19:00", missed),
    at("slot-shared", ahead, "18:00", "19:30", other, missed),
    at("slot-room", ahead + 1, "18:00", "20:00", other),
    ...(random.chance(0.6) ? [at("slot-way-out", ahead + 1, "08:00", "09:30", missed, other)] : []),
  ];
}

function drawDenseSlots(setting: Setting): Slot[] {
  const { random, monday } = setting;
  const { upTo, pick } = random;
  const day = upTo(6);
  return Array.from({ length: 4 + upTo(4) }, (_, index) => {
    const start = pick([480, 540, 600, 660, 720, 840, 960]);
    const end = start + pick([60, 90, 120, 180]);
    const sports = Array.from({ length: 1 + upTo(2) }, () => drawSport(setting));
    const date = addDays(monday, day + pick([0, 0, 1]));
    const id = `slot-${index}`;
    return value(toSlot({ id, date, start: time(start), end: time(end), sports }));
  });
}

function drawSlots(setting: Setting): Slot[] {
  if (setting.isDense) return drawDenseSlots(setting);
  const { random, odds, monday } = setting;
  const slots = random.chance(0.5) ? drawTightSlots(setting) : [];
  const prefix = random.chance(0.2) ? "cr\u00e9neau" : "slot";
  for (let index = 1 + random.upTo(odds.isCrowded ? 24 : 9); index > 0; index -= 1) {
    const slot = drawSlot(setting, `${prefix}-${index}`, addDays(monday, random.upTo(7)));
    const overlaps = slots.some(
      ({ date, start, end }) => date === slot.date && start < slot.end && slot.start < end,
    );
    if (!overlaps || random.chance(odds.overlap)) slots.push(slot);
  }
  return random.shuffled(slots);
}

function drawSession(setting: Setting, id: string, slot: Slot): WeekSession {
  const { upTo, pick, chance } = setting.random;
  const isMisfit = chance(setting.odds.misfit);
  const sport = isMisfit ? drawSport(setting) : pick([slot.sports[0] ?? run, ...slot.sports]);
  const length = lengthOf(slot);
  const fitting = chance(0.5) ? length : 1 + upTo(length);
  const planned = value(
    toPlannedSession({
      ...sport,
      id,
      userId,
      date: slot.date,
      sessionType: drawType(setting),
      tier: pick(TIERS),
      minutes: isMisfit && chance(0.5) ? length + 1 : fitting,
      confirmation: chance(0.8)
        ? entered
        : { kind: "confirmed", confirmedAt: "2026-02-20T08:00:00.000Z" },
    }),
  );
  const place = { ...planned, slotId: slot.id };
  return chance(0.2)
    ? { ...place, fixed: true, cantAttend: chance(0.6) }
    : { ...place, fixed: false };
}

function drawPlan(setting: Setting, slots: readonly Slot[]): WeekSession[] {
  const { pick, chance, shuffled } = setting.random;
  // A session and a slot may share an ID, because the two are never compared.
  const prefix = pick(["session", "session", "s\u00e9ance", "slot"]);
  const plan = slots.flatMap((slot, index) => {
    const isEmpty = slot.id === "slot-room" || (slot.id === "slot-way-out" && chance(0.7));
    if (isEmpty || chance(setting.odds.emptySlot)) return [];
    const first = drawSession(setting, `${prefix}-${index}`, slot);
    if (!chance(setting.odds.overlap / 5)) return [first];
    return [first, drawSession(setting, `${prefix}-${index}-too`, slot)];
  });
  return shuffled(plan);
}

function drawRatings({ random, usualRating }: Setting) {
  const { upTo, chance } = random;
  const rating = () => {
    if (chance(0.3)) return undefined;
    return chance(0.05) ? 0 : Math.min(10, usualRating - 1 + upTo(3));
  };
  return { breathing: chance(0.5) ? rating() : undefined, legs: rating(), upperBody: rating() };
}

function drawLogs(setting: Setting, plan: readonly WeekSession[]) {
  const { random, monday, today } = setting;
  const { upTo, pick, chance, shuffled } = random;
  const logged: LoggedSession[] = [];
  const earlierPlan: PlannedSession[] = [];
  const log = (
    fields: SessionSport & { date: string; sessionType: string; minutes: number },
    plannedSessionId?: string,
  ) => {
    const id = `log-${logged.length}`;
    const ratings = drawRatings(setting);
    // No rule reads the user, so a log under another one counts the same.
    const owner = chance(0.03) ? "another-user" : userId;
    const input = { ...fields, id, userId: owner, effort: upTo(11), ratings, plannedSessionId };
    logged.push(value(toLoggedSession(input)));
  };
  const past = (Date.parse(today) - Date.parse(monday)) / DAY;

  for (const session of plan) {
    if (!chance(session.date <= today ? 0.5 : 0.05)) continue;
    const isOnItsDay = session.date <= today && chance(0.85);
    const date = isOnItsDay ? session.date : addDays(today, -upTo(past + 4));
    const most = chance(0.2) ? pick([900, 1500]) : session.minutes + 60;
    const minutes = chance(0.6) ? session.minutes : 1 + upTo(most);
    const sessionType = chance(0.15) ? drawType(setting) : session.sessionType;
    const sport = chance(0.05) ? drawSport(setting) : session;
    log({ ...sport, date, sessionType, minutes }, session.id);
  }
  for (let count = pick([0, 0, 1, 2]); count > 0; count -= 1) {
    const date = addDays(today, -upTo(4));
    const sport = drawSport(setting);
    log({ ...sport, date, sessionType: drawType(setting), minutes: 30 + upTo(60) });
  }
  for (
    let count = pick([0, 0, 3, 3, 8, 8, 16, 16, 30, chance(0.2) ? 90 : 30]);
    count > 0;
    count -= 1
  ) {
    const longAgo = addDays(today, -pick([28, 30, 31, 364, 365, 366, 730]) + upTo(4) - 2);
    const lately = addDays(today, -upTo(3));
    const usually = addDays(monday, -1 - upTo(60));
    const fields = {
      ...drawSport(setting),
      date: chance(0.1) ? lately : chance(0.15) ? longAgo : usually,
      sessionType: drawType(setting),
      minutes: chance(0.8) ? 60 : 30 + upTo(60),
    };
    if (chance(0.3)) {
      // A plan that was deleted since leaves the log a link to nothing.
      log(fields, chance(0.2) ? `deleted-${count}` : undefined);
      continue;
    }
    const id = `earlier-${earlierPlan.length}`;
    const tier = pick(TIERS);
    const wasMissed = chance(0.2);
    earlierPlan.push(
      value(toPlannedSession({ ...fields, id, userId, tier, confirmation: entered })),
    );
    if (!wasMissed) log(fields, id);
  }
  return { logged: shuffled(logged), earlierPlan: shuffled(earlierPlan) };
}

/** Whole words of the lists, pieces of their phrases, and plain words, in any order and length. */
function drawNote(setting: Setting): string | undefined {
  const { upTo, pick, chance } = setting.random;
  if (chance(0.25)) return undefined;
  if (chance(0.05)) return pick(BLANKS);
  if (chance(0.6))
    return pick(["No gym this week", "Free on Sunday", "It is cold, malgr\u00e9 tout"]);
  const listed = pick(["pain", ...WORDS]);
  // A letter or a digit of any script makes the word another word.
  const odd = pick([
    `x${listed}`,
    `${listed}x`,
    `${listed}2`,
    `${listed}\u0436`,
    `\u0436${listed}`,
    `${listed}\u0663`,
    listed.replaceAll(" ", " x "),
  ]);
  const parts = [chance(0.7) ? listed : odd];
  if (chance(0.3)) parts.push(pick(["malaise", ...WORDS]));
  const fillers = chance(0.1) ? 200 : upTo(8);
  for (let count = fillers; count > 0; count -= 1) {
    parts.push(chance(0.3) ? pick(["a", ...FRAGMENTS]) : pick(["no", ...PLAIN]));
  }
  return setting.random
    .shuffled(parts)
    .map(
      (part) =>
        disguise(setting, part.replaceAll(" ", pick<string>(SEPARATORS))) +
        pick<string>(SEPARATORS),
    )
    .join("");
}

/** A session that the note names, mostly in an empty slot that suits it. */
function sportOf(each: SessionSport): SessionSport {
  return each.sport === "other"
    ? { sport: "other", sportName: each.sportName }
    : { sport: each.sport };
}

function drawNamedSession(setting: Setting, request: ReplanRequest, index: number): NamedSession {
  const { random, odds } = setting;
  const { pick, chance } = random;
  const { slots, plan, logged, earlierPlan } = request;
  const isOdd = chance(odds.oddEdit);
  const taken = new Set<string>(plan.map((session) => session.slotId));
  // The note adds no second session of a sport to a day, so most weeks do not ask for one.
  const empty = random
    .shuffled(slots)
    .find(
      ({ id, date, sports }) =>
        !taken.has(id) &&
        !plan.some((each) => each.date === date && each.sport === sports[0]?.sport),
    );
  const slot = empty !== undefined && !isOdd ? empty : pick([empty, ...slots]);
  const sport = (!isOdd && slot?.sports[0]) || drawSport(setting);
  const history = [...logged, ...earlierPlan];
  const known = random.shuffled(history).find((past) => past.sport === sport.sport);
  const planned = pick([undefined, ...plan, ...earlierPlan]);
  const ownId = sessionId(`named-${chance(0.15) ? 0 : index}`);
  // An ID that only looks like a planned one, or that a log has, is still a new one.
  const lookAlike = pick([
    drawStranger(setting, request),
    sessionId(logged[0]?.id ?? "log-0"),
    logged.find((log) => log.plannedSessionId?.startsWith("deleted"))?.plannedSessionId ??
      sessionId("deleted-1"),
  ]);
  const isRepeated = isOdd && chance(0.6);
  const id = (isRepeated && planned?.id) || (chance(0.1) ? lookAlike : ownId);
  const { sessionType, minutes } = value(
    toPlannedSession({
      ...sport,
      id,
      userId,
      date: slot?.date ?? setting.monday,
      sessionType: known && chance(0.7) ? disguise(setting, known.sessionType) : drawType(setting),
      tier: "optional",
      minutes: known && chance(0.4) ? known.minutes : Math.min(45, slot ? lengthOf(slot) : 45),
      confirmation: entered,
    }),
  );
  const fromLogs = (["sessionType", "minutes"] as const).filter(() => chance(0.25));
  const at = slot && chance(0.9) ? slot.id : pick([slotId("added-0"), slotId("nowhere")]);
  // The type has no tier. One that comes along from an untyped caller must not count.
  const stray = chance(0.1) ? { tier: pick(TIERS) } : {};
  return { ...sport, ...stray, id, slotId: at, sessionType, minutes, fromLogs };
}

/** One or two orders on a day that holds a session, so that some repeat or contradict each other. */
function drawOrders({ random }: Setting, { plan, weekStart }: ReplanRequest): Assumption[] {
  const { pick, chance } = random;
  // Often a day that no planned session is on, because an edit can bring two sessions there.
  const anyDay = addDays(weekStart, random.upTo(7)) as CalendarDate;
  const planned = pick([undefined, ...plan])?.date ?? weekStart;
  const date = chance(0.5) ? anyDay : planned;
  const order = (): Assumption => ({
    kind: "order",
    date,
    first: pick(["strength", "endurance"]),
  });
  return chance(0.4) ? [order(), order()] : [order()];
}

function drawAssumptions(setting: Setting, request: ReplanRequest): Assumption[] {
  const { random, odds } = setting;
  const { upTo, pick, chance, shuffled } = random;
  if (!chance(request.note === undefined ? odds.assume / 4 : odds.assume)) return [];
  const slots = request.slots.map((slot) => slot.id);
  const [often = slotId("added-0")] = slots;
  const [known] = request.slots;
  const drawOne = (index: number): Assumption[] => {
    const planned = pick([sessionId("unknown"), ...request.plan.map((session) => session.id)]);
    // One slot comes up often, so that two assumptions meet on it.
    const removed = pick([slotId("added-0"), slotId("added-1"), often, often, ...slots]);
    switch (upTo(7)) {
      case 0:
        return [{ kind: "give-up", sessionId: planned }];
      case 5: {
        const [today] = shuffled(request.plan).filter(({ date }) => date === request.requestedOn);
        const skipped = chance(0.8) ? today?.id : undefined;
        return [{ kind: "skip", sessionId: skipped ?? planned }];
      }
      case 1:
        return [{ kind: "remove-slot", slotId: removed }];
      case 2: {
        const listed = request.slots.find((slot) => slot.id === removed)?.sports ?? [];
        const sports = [...listed.filter(() => chance(0.5)), drawSport(setting)];
        return [{ kind: "remove-slot", slotId: removed, sports: sports.slice(0, upTo(3)) }];
      }
      case 3:
        return drawOrders(setting, request);
      case 4: {
        const session = drawNamedSession(setting, request, index);
        if (chance(0.6)) return [{ kind: "add-session", session }];
        const id = chance(0.85) ? `brought-${index}` : pick(["added-0", ...slots]);
        const own = drawSlot(setting, id, addDays(request.weekStart, upTo(7)));
        const slot = { ...own, sports: [...own.sports, sportOf(session)] };
        const slotted = chance(0.85) ? { ...session, slotId: slot.id } : session;
        return [{ kind: "add-session", session: slotted, slot }];
      }
      default: {
        // The note may describe a slot that the template already has.
        if (known && chance(0.15)) return [{ kind: "add-slot", slot: known }];
        const repeated = pick(["added-0", "added-0", "added-1", ...slots]);
        // The same weekday of another week is as much outside this one as next Monday is.
        const day = chance(0.1) ? pick([-7, 7, 9, 365]) : upTo(9) - 1;
        const date = addDays(request.weekStart, day);
        const slot = drawSlot(setting, chance(0.6) ? `added-${index}` : repeated, date);
        return [{ kind: "add-slot", slot }];
      }
    }
  };
  const drawn = Array.from({ length: 1 + upTo(odds.isCrowded ? 12 : 4) }, (_, index) =>
    drawOne(index),
  ).flat();
  const wayOut = request.slots.find((slot) => slot.id === "slot-way-out");
  if (wayOut !== undefined && chance(0.6)) {
    const [sport] = wayOut.sports;
    const removed = { kind: "remove-slot", slotId: wayOut.id } as const;
    drawn.push(sport && chance(0.6) ? { ...removed, sports: [sport] } : removed);
  }
  return shuffled(drawn);
}

/** An ID that no session of the week has, though it may look like one. */
function drawStranger({ random }: Setting, { plan, earlierPlan }: ReplanRequest) {
  const like = plan[0]?.id ?? "session-1";
  const text = random.pick([
    "unknown",
    earlierPlan[0]?.id ?? "unknown",
    like.toUpperCase(),
    like.normalize("NFD").replace(/\p{M}/gu, ""),
    `${like}0`,
    like.slice(0, -1),
  ]);
  return plan.some((session) => session.id === text) ? sessionId("unknown") : sessionId(text);
}

/**
 * Mostly the edits a sensible replanner would make, so that many proposals
 * reach the last group of rules, with a wrong one now and then.
 */
function drawEdits(
  setting: Setting,
  request: ReplanRequest,
  assumptions: readonly Assumption[],
): Edit[] {
  const { random, odds, today } = setting;
  const { pick, chance } = random;
  const added = assumptions.flatMap((each) => (each.kind === "add-slot" ? [each.slot] : []));
  const slots = random.shuffled([...request.slots, ...added]);
  const isDone = (session: WeekSession) =>
    request.logged.some((log) => log.plannedSessionId === session.id);
  const taken = new Set<string>(request.plan.map((session) => session.slotId));
  const edits: Edit[] = [];
  const isEdited = (session: WeekSession) => edits.some((edit) => edit.sessionId === session.id);

  const suits = (session: WeekSession, slot: Slot) =>
    slot.date >= today &&
    lengthOf(slot) >= session.minutes &&
    slot.sports.some((sport) => sport.sport === session.sport);
  const goodSlots = (session: WeekSession) =>
    slots.filter((slot) => !taken.has(slot.id) && suits(session, slot));
  const dropOne = (session: WeekSession) => {
    edits.push({ kind: "drop", sessionId: session.id, reason });
    taken.delete(session.slotId);
  };
  const place = (session: WeekSession, target: SlotId) => {
    taken.add(target);
    taken.delete(session.slotId);
    const kind = session.fixed !== chance(odds.oddEdit) ? "substitute" : "move";
    edits.push({ kind, sessionId: session.id, slotId: target, reason: pick(["", ...REASONS]) });
  };
  /** Empties a slot that suits a session, by a move or a drop of the session that holds it. */
  const makeRoom = (forSession: WeekSession) => {
    for (const session of request.plan) {
      const own = slots.find((slot) => slot.id === session.slotId);
      if (session.fixed || isDone(session) || isEdited(session)) continue;
      if (own === undefined || !suits(forSession, own)) continue;
      const [target] = goodSlots(session);
      if (target !== undefined) return place(session, target.id);
      if (forSession.tier === "key" && chance(0.5)) return dropOne(session);
    }
  };

  for (const session of request.plan) {
    if (isDone(session) && !chance(odds.oddEdit)) continue;
    if (isEdited(session)) continue;
    const isAway = session.fixed && session.cantAttend;
    const needsHelp = session.date < today || isAway;
    if (session.fixed && !isAway && !chance(0.1)) continue;
    const isSacrificed = session.tier === "key" && !needsHelp && chance(odds.dropKey);
    if (!isSacrificed && !chance(needsHelp ? 0.7 : odds.edit)) continue;
    if (isSacrificed || chance(needsHelp ? 0.2 : 0.45)) {
      dropOne(session);
      continue;
    }
    if (goodSlots(session).length === 0 && chance(0.8)) makeRoom(session);
    const [first, ...rest] = goodSlots(session);
    const plain = session.slotId.normalize("NFD").replace(/\p{M}/gu, "");
    const like = slotId(pick([session.slotId.toUpperCase(), plain, `${session.slotId}0`]));
    const anywhere = pick([slotId("nowhere"), like, ...slots.map((slot) => slot.id)]);
    if (first && !chance(odds.badTarget)) place(session, pick([first, ...rest]).id);
    else if (chance(odds.badTarget)) place(session, anywhere);
  }

  const stranger = drawStranger(setting, request);
  if (chance(odds.oddEdit)) edits.push({ kind: "drop", sessionId: stranger, reason });
  for (let count = 2; count > 0 && chance(odds.oddEdit * 2); count -= 1) {
    const joining = assumptions.flatMap((each) => (each.kind === "add-session" ? [each] : []));
    const known = [...request.plan, ...joining.map((each) => each.session)];
    const again = pick([stranger, ...known.map((session) => session.id)]);
    const target = pick([slotId("nowhere"), ...slots.map((slot) => slot.id)]);
    const kind = pick<Edit["kind"]>(["move", "substitute", "drop"]);
    edits.push(
      kind === "drop"
        ? { kind, sessionId: again, reason }
        : { kind, sessionId: again, slotId: target, reason },
    );
  }
  return random.shuffled(edits);
}

function drawExceptions(
  { random, odds }: Setting,
  { plan }: ReplanRequest,
  assumptions: readonly Assumption[],
): Exception[] {
  const { pick, chance } = random;
  const joining = assumptions.flatMap((each) => (each.kind === "add-session" ? [each] : []));
  const ids = [
    ...plan.map((session) => session.id),
    ...joining.map((each) => each.session.id),
    sessionId("unknown"),
  ];
  const drawn = ids.flatMap((id) =>
    (["P1", "P2", "P3"] as const).flatMap((rule) =>
      Array.from({ length: chance(odds.explain) ? pick([1, 1, 2]) : 0 }, (): Exception => {
        return { rule, sessionId: id, why: chance(0.85) ? pick(REASONS) : pick(BLANKS) };
      }),
    ),
  );
  return random.shuffled(drawn);
}

export type GeneratedWeek = { readonly request: ReplanRequest; readonly proposal: Proposal };

/** An invented week and a proposal for it. The same seed gives the same week. */
export function generateWeek(seed: number): GeneratedWeek {
  const random = randomFrom(seed);
  const { pick, chance } = random;
  const monday = pick(MONDAYS);
  const isDense = chance(0.35);
  const setting: Setting = {
    isDense,
    random,
    odds: drawOdds(random),
    monday,
    today: addDays(monday, pick([0, 1, 2, 3, 4, 5, 6, 2, 3, 4])),
    sports: chance(isDense ? 0.9 : 0.4)
      ? pick([[gym, run], [run], [run, climb], NAME_SETS[0].map((name) => named(name))])
      : [],
    types: pick<Setting["types"]>(TYPE_SETS),
    names: pick<Setting["names"]>(NAME_SETS),
    usualRating: pick([3, 6, 7, 7, 8, 8, 9]),
  };
  const slots = drawSlots(setting);
  const plan = drawPlan(setting, slots);
  const { logged, earlierPlan } = drawLogs(setting, plan);
  const request = value(
    toReplanRequest({
      weekStart: monday,
      requestedOn: setting.today,
      slots,
      plan,
      logged,
      earlierPlan,
      note: drawNote(setting),
      continuesPastEmergency: chance(0.7),
    }),
  );
  const assumptions = drawAssumptions(setting, request);
  return {
    request,
    proposal: {
      week: chance(0.3) ? "lighter" : "ordinary",
      assumptions,
      edits: drawEdits(setting, request, assumptions),
      exceptions: drawExceptions(setting, request, assumptions),
      noteMentions: chance(0.06) ? pick(["health", "emergency"]) : "nothing",
    },
  };
}
