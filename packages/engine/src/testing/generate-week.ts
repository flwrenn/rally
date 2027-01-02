import {
  type AddedSession,
  type Assumption,
  type BlockedTime,
  type CalendarDate,
  type Edit,
  ENGLISH_EMERGENCY_WORDS,
  ENGLISH_HEALTH_WORDS,
  type Exception,
  FRENCH_EMERGENCY_WORDS,
  FRENCH_HEALTH_WORDS,
  IDEAS,
  type LoggedSession,
  type Place,
  type PlannedSession,
  type Proposal,
  type ReplanRequest,
  type SessionSport,
  TIERS,
  type TimeOfDay,
  toBlockedTime,
  toLoggedSession,
  toPlannedSession,
  toReplanRequest,
  type WeekSession,
} from "../index.ts";
import { climb, gym, named, run, sessionId, value } from "../scenarios/build.ts";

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
    timed: pick([0, 0.3, 0.6, 1]),
    fixed: pick([0, 0.15, 0.5]),
    assume: pick([0, 0.3, 0.9]),
    oddEdit: pick([0, 0, 0.1]),
    badTarget: pick([0, 0, 0.05, 0.4]),
    explain: pick([0, 0.4, 1]),
    dropKey: pick([0, 0, 0.8]),
    isCrowded: chance(0.05),
    disguise: pick([0, 0.5]),
    edit: pick([0.1, 0.25, 0.7]),
  };
}

/** The open hours of one day, from and to a minute. */
type Window = { readonly from: number; readonly to: number };

/** What stays the same for all the draws of one week. */
type Setting = {
  readonly random: Random;
  readonly odds: ReturnType<typeof drawOdds>;
  readonly theme: Theme;
  readonly monday: string;
  readonly today: string;
  /** The hours that are left open on each day, in one or two parts. */
  readonly windows: readonly (readonly Window[])[];
  /** The few days that most sessions are on, so that many rules meet on a few sessions. */
  readonly days: readonly number[];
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
  ["\u0439\u043e\u0433\u0430", "\u0438\u043e\u0433\u0430"],
  ["\u30ac\u30b9", "\u30ab\u30b9"],
] as const;
const MARKS = ["\u0301", "\u0327", "\u030a", "\u0308", "\u064e", "\u20dd"] as const;
const BLANKS = ["", " ", "\n\t", "\u00a0", "\u3000", "\u0085", "\u200b", "\u3164"] as const;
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

/**
 * What a week is about. In "pairs", gym sessions and runs share a day at known
 * times, which P1 needs. In "full", sessions fill the open hours to the minute,
 * so that a missed one has no way back but the hours of another, which P3 needs.
 */
const THEMES = ["any", "any", "any", "pairs", "full", "scarce"] as const;
type Theme = (typeof THEMES)[number];

/** Mostly a few open hours a day, so that sessions compete for them. */
function drawWindows({ upTo, pick, chance }: Random, theme: Theme): Window[][] {
  if (theme === "full") {
    const day = [{ from: 480, to: 480 + pick([60, 90, 120]) }];
    return Array.from({ length: 7 }, () => (chance(0.1) ? [] : day));
  }
  if (theme === "scarce") {
    const from = pick([360, 480, 1080]);
    const day = [{ from, to: from + pick([90, 120, 240]) }];
    return Array.from({ length: 7 }, () => (chance(0.3) ? day : []));
  }
  const isWide = theme === "pairs" || chance(0.3);
  return Array.from({ length: 7 }, () => {
    if (isWide || chance(0.15)) return [{ from: 360, to: 1320 }];
    if (chance(0.08)) return [];
    if (chance(0.05)) return [{ from: 0, to: 1440 }];
    if (chance(0.08)) return [{ from: 1440 - pick([60, 120, 240]), to: 1440 }];
    const from = pick([360, 420, 480, 540]) + (chance(0.1) ? 1 : 0);
    const first = { from, to: from + pick([30, 60, 90, 120, 121, 150, 180, 240]) };
    if (chance(0.5)) return [first];
    const later = first.to + pick([1, 30, 60, 300]);
    return [first, { from: later, to: later + 30 * (1 + upTo(8)) }];
  });
}

function toBlock(date: string, { from, to }: Window, sports?: SessionSport[]): BlockedTime {
  const span = { date, start: time(from), end: time(to) };
  return value(toBlockedTime(sports ? { ...span, sports } : span));
}

/** Everything outside the windows, in parts that sometimes overlap, and some hours of one sport. */
function drawBlocked(setting: Setting): BlockedTime[] {
  const { random, monday, windows } = setting;
  const { upTo, pick, chance } = random;
  const outside = windows.flatMap((open, day) => {
    const date = addDays(monday, day);
    const edges = [0, ...open.flatMap(({ from, to }) => [from, to]), 1440];
    return edges.flatMap((from, index) => {
      const to = edges[index + 1];
      return index % 2 === 0 && to !== undefined && to > from ? [toBlock(date, { from, to })] : [];
    });
  });
  const extra = Array.from({ length: pick([0, 0, 1, 2, 4]) }, () => {
    const from = 30 * upTo(47);
    const to = Math.min(1440, from + pick([30, 60, 180, 600]));
    const sports = Array.from({ length: 1 + upTo(2) }, () => drawSport(setting));
    const date = addDays(monday, pick([0, ...setting.days]));
    return toBlock(date, { from, to }, chance(0.8) ? sports : undefined);
  });
  return random.shuffled([...outside, ...extra]);
}

/** A day and maybe a start time, mostly one at which a session of that length has room. */
function drawPlace(
  setting: Setting,
  day: number,
  minutes: number,
  timed = setting.odds.timed,
): Place {
  const { random, monday, windows } = setting;
  const { upTo, pick, chance } = random;
  const date = addDays(monday, day) as CalendarDate;
  if (!chance(timed)) return { date };
  const [first = { from: 480, to: 720 }, ...rest] = windows[day] ?? [];
  const { from, to } = pick([first, ...rest]);
  const at = pick([
    from,
    to - minutes,
    from + 30 * upTo(8),
    from + 30 * upTo(30),
    to - minutes + 1,
  ]);
  const start = Math.max(0, Math.min(1439, chance(0.05) ? upTo(1440) : at));
  return { date, start: time(start) as TimeOfDay };
}

function drawMinutes({ random, windows, theme }: Setting, day: number): number {
  const { upTo, pick, chance } = random;
  const [window] = windows[day] ?? [];
  const open = window ? window.to - window.from : 60;
  if (theme === "full" && chance(0.8)) return pick([open, open, open / 2, 60]);
  if (theme === "scarce" && chance(0.8)) return pick([240, 120, 90, 60, 30]);
  const part = pick([open, open / 2, open / 3, open - 30, open - 60, open + 1]);
  if (chance(0.3)) return Math.max(1, Math.round(part));
  return chance(0.03)
    ? pick([600, 961, 1440, 1441, 3000])
    : pick([30, 45, 60, 60, 90, 120, 1 + upTo(180)]);
}

function drawDay({ random, days }: Setting): number {
  const [first = 0, ...rest] = days;
  return random.chance(0.75) ? random.pick([first, ...rest]) : random.upTo(7);
}

function drawPlanned(setting: Setting, id: string, date: string, minutes: number): PlannedSession {
  const confirmed = { kind: "confirmed", confirmedAt: "2026-02-20T08:00:00.000Z" } as const;
  return value(
    toPlannedSession({
      ...drawSport(setting),
      id,
      userId,
      date,
      sessionType: drawType(setting),
      tier: setting.random.pick(
        setting.theme === "scarce" ? (["key", "key", "optional"] as const) : TIERS,
      ),
      minutes,
      confirmation: setting.random.chance(0.8) ? entered : confirmed,
    }),
  );
}

/** Where the plan of a tidy week puts its next session, after the ones that are there. */
function takeRoom(
  { random, windows, theme }: Setting,
  used: Map<number, number>,
  day: number,
  wanted: number,
): { from: number; minutes: number } | undefined {
  const [window] = windows[day] ?? [];
  if (window === undefined) return undefined;
  const { pick, chance } = random;
  const usual = theme === "pairs" ? pick([120, 179, 180, 181, 240, 360, 400]) : 0;
  const after = used.get(day);
  const gap = after === undefined || chance(0.1) ? 0 : usual;
  const from = (after ?? window.from) + gap;
  const minutes = Math.min(wanted, window.to - from);
  if (minutes < 1) return undefined;
  used.set(day, from + minutes);
  return { from, minutes };
}

function drawPlan(setting: Setting): WeekSession[] {
  const { odds, theme, monday, random } = setting;
  const { upTo, pick, chance, shuffled } = random;
  const prefix = pick(["session", "session", "s\u00e9ance", "log"]);
  const count = odds.isCrowded ? 12 : (theme === "full" ? 4 : 1) + upTo(7);
  const isTidy = theme !== "scarce" && chance(0.8);
  const used = new Map<number, number>();
  const plan = Array.from({ length: count }, (_, index): WeekSession[] => {
    const day = theme === "full" ? upTo(7) : drawDay(setting);
    const wanted = drawMinutes(setting, day);
    const room = isTidy ? takeRoom(setting, used, day, wanted) : undefined;
    if (isTidy && room === undefined) return [];
    const minutes = room?.minutes ?? wanted;
    const date = addDays(monday, day) as CalendarDate;
    const start = room && chance(odds.timed) ? { start: time(room.from) as TimeOfDay } : {};
    const place = room ? { date, ...start } : drawPlace(setting, day, minutes);
    const planned = {
      ...drawPlanned(setting, `${prefix}-${index}`, date, minutes),
      ...place,
      // Often one that does not fit, because the mark matters only there.
      inBlockedTime: chance(isTidy ? 0.1 : 0.5),
    };
    return [
      chance(odds.fixed)
        ? { ...planned, fixed: true, cantAttend: chance(0.4) }
        : { ...planned, fixed: false },
    ];
  });
  return shuffled(plan.flat());
}

/** The time of the request: midnight, or some time that cuts into the open hours of the day. */
function drawTime({ random, monday, today, windows }: Setting): string {
  const { upTo, pick } = random;
  const [window = { from: 480, to: 600 }] =
    windows[(Date.parse(today) - Date.parse(monday)) / DAY] ?? [];
  const middle = window.from + 30 * upTo(Math.ceil((window.to - window.from) / 30));
  return time(
    Math.min(1439, pick([0, 0, window.from, window.from + 1, middle, middle, 30 * upTo(48)])),
  );
}

function drawNextPlan(setting: Setting): PlannedSession[] {
  const { upTo, pick, chance } = setting.random;
  return Array.from({ length: pick([0, 0, 1, 3]) }, (_, index) => {
    const day = chance(0.7) ? 7 : 7 + upTo(7);
    return drawPlanned(setting, `next-${index}`, addDays(setting.monday, day), 60);
  });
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
      // A plan that was deleted since leaves the log a link to nothing. Others name a session of
      // next week, or one that only looks like it, because the note adds it.
      const link = pick([`deleted-${count}`, `next-${upTo(3)}`, `added-${upTo(4)}`]);
      const isTaken = logged.some(({ plannedSessionId }) => plannedSessionId === link);
      log(fields, chance(0.3) && !isTaken ? link : undefined);
      continue;
    }
    const id = `earlier-${earlierPlan.length}`;
    const tier = pick(TIERS);
    const wasMissed = chance(0.2);
    // It can be logged this week, but it was planned for an earlier one.
    const date = fields.date < monday ? fields.date : addDays(monday, -1 - upTo(3));
    const planned = { ...fields, date, id, userId, tier, confirmation: entered };
    earlierPlan.push(value(toPlannedSession(planned)));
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

/** An ID that no session of the week has, though it may look like one. */
function drawStranger({ random }: Setting, { plan, earlierPlan, nextPlan }: ReplanRequest) {
  const like = plan[0]?.id ?? "session-1";
  const text = random.pick([
    "unknown",
    earlierPlan[0]?.id ?? "unknown",
    nextPlan[0]?.id ?? "unknown",
    like.toUpperCase(),
    like.normalize("NFD").replace(/\p{M}/gu, ""),
    `${like}0`,
    like.slice(0, -1),
  ]);
  return plan.some((session) => session.id === text) ? sessionId("unknown") : sessionId(text);
}

/** The average length plus 10%, rounded up to 5 minutes, or something close to it. */
function drawUsualMinutes(setting: Setting, sport: SessionSport, logged: readonly LoggedSession[]) {
  const same = logged.filter((log) => log.sport === sport.sport);
  if (same.length === 0) return 45;
  const total = same.reduce((sum, { minutes }) => sum + minutes, 0);
  const usual = Math.ceil((total / same.length) * 0.22 - 1e-9) * 5;
  const other = setting.random.pick([usual - 5, usual + 5, same[0]?.minutes ?? usual]);
  return Math.max(1, setting.random.chance(0.8) ? usual : other);
}

/** A session that the note adds, mostly on a day that has none of its sport. */
function drawAdded(setting: Setting, request: ReplanRequest, index: number): AddedSession {
  const { random, odds } = setting;
  const { pick, chance, shuffled } = random;
  const { plan, logged, earlierPlan } = request;
  const [meant] = shuffled(plan.filter((each) => each.fixed && each.date >= request.requestedOn));
  if (meant && chance(0.2)) {
    // The model takes the user's words about a fixed session for a session of its own.
    const { sport, sportName, date, start, minutes, sessionType } = meant;
    const same = sport === "other" ? { sport, sportName } : { sport };
    const place = start === undefined || chance(0.2) ? { date } : { date, start };
    const length = pick([minutes, Math.ceil(minutes / 2), 30]) as typeof minutes;
    const id = sessionId(`added-${index}`);
    const added = { ...same, ...place, id, sessionType, minutes: length };
    return { ...added, fromLogs: [], isExtra: chance(0.3) };
  }
  const isOdd = chance(odds.oddEdit);
  const sport = drawSport(setting);
  const isTaken = (each: number) =>
    plan.some(
      ({ date, sport: other }) => date === addDays(setting.monday, each) && other === sport.sport,
    );
  const [quiet] = shuffled([0, 1, 2, 3, 4, 5, 6]).filter((each) => !isTaken(each));
  const day = chance(0.03) ? pick([-1, 7]) : isOdd ? drawDay(setting) : (quiet ?? drawDay(setting));
  const known = shuffled([...logged, ...earlierPlan]).find((past) => past.sport === sport.sport);
  const minutes = chance(0.5)
    ? drawUsualMinutes(setting, sport, logged)
    : drawMinutes(setting, day);
  const planned = pick([undefined, ...plan, ...earlierPlan, ...request.nextPlan]);
  const lookAlike = pick([drawStranger(setting, request), sessionId(logged[0]?.id ?? "log-0")]);
  const ownId = sessionId(`added-${chance(0.15) ? 0 : index}`);
  const id = (isOdd && chance(0.6) && planned?.id) || (chance(0.1) ? lookAlike : ownId);
  const typed = drawPlanned(setting, id, setting.monday, minutes);
  const sessionType =
    known && chance(0.7) ? disguise(setting, known.sessionType) : typed.sessionType;
  // The type has no tier. One that comes along from an untyped caller must not count.
  const stray = chance(0.1) ? { tier: pick(TIERS) } : {};
  return {
    ...sport,
    ...stray,
    ...drawPlace(setting, day, minutes),
    id,
    sessionType: sessionType as AddedSession["sessionType"],
    minutes: typed.minutes,
    fromLogs: (["sessionType", "minutes"] as const).filter(() => chance(0.25)),
    isExtra: chance(0.2),
  };
}

function drawAssumptions(setting: Setting, request: ReplanRequest): Assumption[] {
  const { random, odds, monday, windows } = setting;
  const { upTo, pick, chance, shuffled } = random;
  if (!chance(request.note === undefined ? odds.assume / 4 : odds.assume)) return [];
  const drawSpan = (): BlockedTime => {
    const day = drawDay(setting);
    const [window = { from: 480, to: 600 }] = windows[day] ?? [];
    const some = 30 * upTo(47);
    const span = pick([
      { from: 0, to: 1440 },
      window,
      { from: window.from, to: Math.min(1440, window.from + 60) },
      { from: Math.max(0, window.from - 60), to: window.from + 1 },
      { from: some, to: Math.min(1440, some + 30 * (1 + upTo(10))) },
    ]);
    const sports = Array.from({ length: 1 + upTo(2) }, () => drawSport(setting));
    const drawn = toBlock(addDays(monday, day), span, chance(0.3) ? sports : undefined);
    // A model may give a time that ends before it starts. It has no minute in it.
    const isTurned = chance(0.05) && drawn.end !== "24:00";
    return isTurned ? { ...drawn, start: drawn.end, end: drawn.start } : drawn;
  };
  const drawOne = (index: number): Assumption[] => {
    const about = pick([sessionId("unknown"), ...request.plan.map((session) => session.id)]);
    const minutes = request.plan.find(({ id }) => id === about)?.minutes ?? 60;
    switch (upTo(9)) {
      case 0:
        return [{ kind: "give-up", sessionId: about }];
      case 1: {
        const [today] = shuffled(request.plan).filter(({ date }) => date === request.requestedOn);
        return [{ kind: "skip", sessionId: (chance(0.8) ? today?.id : undefined) ?? about }];
      }
      case 2: {
        const [fixed] = shuffled(request.plan).filter((session) => session.fixed);
        return [
          { kind: "cannot-attend", sessionId: (chance(0.8) ? fixed?.id : undefined) ?? about },
        ];
      }
      case 3:
      case 4: {
        const day = chance(0.03) ? pick([-1, 7]) : drawDay(setting);
        return [{ kind: "put", sessionId: about, ...drawPlace(setting, day, minutes) }];
      }
      case 5:
        return [{ kind: "add-session", session: drawAdded(setting, request, index) }];
      case 6:
        return [{ kind: "open", ...drawSpan() }];
      case 7:
        return [{ kind: "block", ...drawSpan() }];
      default: {
        const date = addDays(monday, drawDay(setting)) as CalendarDate;
        const order = (): Assumption => {
          return { kind: "order", date, first: pick(["strength", "endurance"]) };
        };
        return Array.from({ length: pick([1, 1, 2, 3]) }, order);
      }
    }
  };
  const count = 1 + upTo(odds.isCrowded ? 12 : 4);
  return Array.from({ length: count }, (_, index) => drawOne(index)).flat();
}

/**
 * Mostly the edits a sensible replanner would make, so that many proposals
 * reach the last group of rules, with a wrong one now and then.
 */
function drawEdits(
  setting: Setting,
  request: ReplanRequest,
  assumptions: readonly Assumption[],
  isLighter: boolean,
): Edit[] {
  const { random, odds, today, monday } = setting;
  const { upTo, pick, chance } = random;
  const isDone = ({ id }: WeekSession) => request.logged.some((log) => log.plannedSessionId === id);
  const put = new Set(assumptions.flatMap((each) => (each.kind === "put" ? [each.sessionId] : [])));
  const away = new Set(
    assumptions.flatMap((each) => (each.kind === "cannot-attend" ? [each.sessionId] : [])),
  );
  const past = (Date.parse(today) - Date.parse(monday)) / DAY;
  const drawTarget = (session: WeekSession): Place => {
    const usual = chance(0.5) ? past + upTo(7 - past) : Math.max(past, drawDay(setting));
    const own = (Date.parse(session.date) - Date.parse(monday)) / DAY;
    const later = Math.min(6, Math.max(past, own + 1));
    const day = chance(odds.badTarget)
      ? upTo(10) - 1
      : pick([usual, usual, isLighter ? later : own]);
    return drawPlace(setting, day, session.minutes);
  };
  const place = (session: WeekSession): Edit => {
    const isAway = session.fixed && (session.cantAttend || away.has(session.id));
    const kind = isAway !== chance(odds.oddEdit) ? "substitute" : "move";
    return { kind, sessionId: session.id, reason: pick(["", ...REASONS]), ...drawTarget(session) };
  };
  /** Takes the day of a session that has to go for it. */
  const pushOut = (missed: WeekSession): Edit[] => {
    const isFree = (each: WeekSession) => !each.fixed && !isDone(each) && !put.has(each.id);
    const other = random.shuffled(request.plan).find((each) => each.date >= today && isFree(each));
    if (other === undefined) return [];
    const gone: Edit = chance(0.7) ? { kind: "drop", sessionId: other.id, reason } : place(other);
    const { date } = other;
    return [gone, { kind: "move", sessionId: missed.id, date, reason: pick(REASONS) }];
  };
  const [missed] = request.plan.filter(
    (each) => each.date < today && !each.fixed && !isDone(each) && !put.has(each.id),
  );
  if (missed && chance(setting.theme === "full" ? 0.8 : 0.05)) return pushOut(missed);
  const edits = request.plan.flatMap((session): Edit[] => {
    const isOdd = chance(odds.oddEdit);
    if ((isDone(session) || put.has(session.id)) && !isOdd) return [];
    const isAway = session.fixed && (session.cantAttend || away.has(session.id));
    const needsHelp = session.date < today || isAway;
    const isReplaced = assumptions.some(
      (each) => each.kind === "add-session" && each.session.date === session.date,
    );
    if (session.fixed && !isAway && !chance(isReplaced ? 0.5 : 0.15)) return [];
    const isSacrificed = session.tier === "key" && !needsHelp && chance(odds.dropKey);
    if (!isSacrificed && !chance(needsHelp ? 0.7 : odds.edit)) return [];
    const isDropped = isSacrificed || (session.fixed && !isAway) || chance(needsHelp ? 0.2 : 0.35);
    return isDropped ? [{ kind: "drop", sessionId: session.id, reason }] : [place(session)];
  });
  const stranger = drawStranger(setting, request);
  if (chance(odds.oddEdit)) edits.push({ kind: "drop", sessionId: stranger, reason });
  for (let count = 2; count > 0 && chance(odds.oddEdit * 2); count -= 1) {
    const joining = assumptions.flatMap((each) => (each.kind === "add-session" ? [each] : []));
    const known = [...request.plan, ...joining.map((each) => each.session)];
    const again = pick([stranger, ...known.map((session) => session.id)]);
    const kind = pick<Edit["kind"]>(["move", "substitute", "drop"]);
    const target = drawPlace(setting, upTo(7), 60);
    edits.push(
      kind === "drop"
        ? { kind, sessionId: again, reason }
        : { kind, sessionId: again, reason, ...target },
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
  const alone = ids.map((id) => [id]);
  // A pair can stand in either order, and a reason may name a session too many.
  const pairs = ids.flatMap((one, index) =>
    ids.slice(index + 1).map((other) => {
      const pair = chance(0.5) ? [one, other] : [other, one];
      if (chance(0.05)) return chance(0.5) ? [one, one] : [other, one, one];
      return chance(0.05) ? [...pair, sessionId("unknown")] : pair;
    }),
  );
  const named = { P1: [...alone, ...pairs], P2: [...alone, ...pairs], P3: alone };
  const drawn = (["P1", "P2", "P3"] as const).flatMap((rule) =>
    named[rule].flatMap((sessionIds) =>
      Array.from({ length: chance(odds.explain) ? pick([1, 1, 2]) : 0 }, (): Exception => {
        return { rule, sessionIds, why: chance(0.85) ? pick(REASONS) : pick(BLANKS) };
      }),
    ),
  );
  return random.shuffled(drawn);
}

export type GeneratedWeek = { readonly request: ReplanRequest; readonly proposal: Proposal };

function drawSetting(random: Random): Setting {
  const { upTo, pick, chance } = random;
  const monday = pick(MONDAYS);
  const day = upTo(6);
  const theme = pick(THEMES);
  const odds = drawOdds(random);
  const anyDays = pick([
    [0, 1, 2, 3, 4, 5, 6],
    [day, day + 1],
    [day, 5, 6],
  ]);
  const anySports = chance(0.6)
    ? pick([[gym, run], [run], [run, climb], NAME_SETS[0].map((name) => named(name))])
    : [];
  return {
    random,
    odds: {
      ...odds,
      ...(theme === "pairs" ? { timed: 1 } : {}),
      ...(theme === "scarce" ? { dropKey: 0.6, assume: 0.9 } : {}),
    },
    theme,
    monday,
    today: addDays(monday, pick([0, 1, 2, 3, 4, 5, 6, 2, 3, 4])),
    windows: drawWindows(random, theme),
    days: theme === "pairs" ? [5, 6] : anyDays,
    sports: theme === "pairs" ? [gym, run] : theme === "scarce" && chance(0.8) ? [run] : anySports,
    types: pick<Setting["types"]>(TYPE_SETS),
    names: pick<Setting["names"]>(NAME_SETS),
    usualRating: pick([3, 6, 7, 7, 8, 8, 9]),
  };
}

function drawRequest(setting: Setting): ReplanRequest {
  const plan = drawPlan(setting);
  const { logged, earlierPlan } = drawLogs(setting, plan);
  return value(
    toReplanRequest({
      weekStart: setting.monday,
      requestedOn: setting.today,
      requestedAt: drawTime(setting),
      blocked: drawBlocked(setting),
      plan,
      logged,
      earlierPlan,
      nextPlan: drawNextPlan(setting),
      note: drawNote(setting),
      continuesPastEmergency: setting.random.chance(0.7),
    }),
  );
}

function drawProposal(setting: Setting, request: ReplanRequest): Proposal {
  const { pick, chance } = setting.random;
  const assumptions = drawAssumptions(setting, request);
  const idea = chance(0.1) ? "lighter-week" : pick([...IDEAS]);
  return {
    idea,
    assumptions,
    edits: drawEdits(setting, request, assumptions, idea === "lighter-week"),
    exceptions: drawExceptions(setting, request, assumptions),
    noteMentions: chance(0.06) ? pick(["health", "emergency"]) : "nothing",
  };
}

/** An invented week and a proposal for it. The same seed gives the same week. */
export function generateWeek(seed: number): GeneratedWeek {
  const setting = drawSetting(randomFrom(seed));
  const request = drawRequest(setting);
  return { request, proposal: drawProposal(setting, request) };
}

/** An invented week with up to four proposals, some of them the same week told in another order. */
export function generateReplan(seed: number): {
  readonly request: ReplanRequest;
  readonly proposals: readonly Proposal[];
} {
  const setting = drawSetting(randomFrom(seed));
  const request = drawRequest(setting);
  const { upTo, pick, chance, shuffled } = setting.random;
  const proposals: Proposal[] = [];
  for (let count = upTo(5); count > 0; count -= 1) {
    const [earlier] = shuffled(proposals);
    if (earlier === undefined || chance(0.6)) {
      proposals.push(drawProposal(setting, request));
      continue;
    }
    // The same added session, in other capitals or with other accents, or now and then another one.
    const assumptions = earlier.assumptions.map((each): Assumption => {
      if (each.kind !== "add-session" || chance(0.5)) return each;
      const { session } = each;
      const retold = session.sessionType.normalize("NFC").toUpperCase();
      const sessionType = chance(0.8) ? retold : drawType(setting);
      return {
        ...each,
        session: { ...session, sessionType: sessionType as typeof session.sessionType },
      };
    });
    proposals.push({
      ...earlier,
      idea: pick([...IDEAS]),
      edits: shuffled(earlier.edits),
      assumptions,
    });
  }
  return { request, proposals };
}
