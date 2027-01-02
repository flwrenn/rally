import { expect, test } from "vitest";
import {
  type Assumption,
  type BlockedTime,
  isPlannedSessionId,
  isSessionType,
  isSportName,
  isTimeOfDay,
  type LoggedSession,
  type SessionType,
  type TimeOfDay,
  toReplanRequest,
} from "../index.ts";
import {
  accepted,
  because,
  giveUp,
  gym,
  move,
  open,
  propose,
  run,
  session,
  unplanned,
  value,
  week,
} from "../scenarios/build.ts";
import { compare } from "./compare.ts";
import { comparePair } from "./compare-text.ts";
import { matching, NUMBERS, PATTERNS, STRINGS } from "./constants.ts";
import { SITUATIONS } from "./situations.ts";
import { LISTED } from "./words.ts";

// Input made from the strings, numbers, and patterns in the engine's own source.

const PARTS = [
  " is sick",
  "sore",
  "chest pain",
  " has the flu",
  "a cold",
  " ",
  " and mal",
  "ok",
  "x",
];

test("the source gives up its constants", () => {
  expect(STRINGS).toEqual(expect.arrayContaining(["ahead", "drop", "gym", "trail-running"]));
  expect(NUMBERS).toEqual(expect.arrayContaining([3, 7, 60, 180, 1_440, 86_400_000]));
  expect(PATTERNS.length).toBeGreaterThan(3);
});

const empty = week({ today: "wed", plan: [] });
const nothing = propose("", accepted()).proposal;

function read(note: string): void {
  const request = value(toReplanRequest({ ...empty, note }));
  compare(request, nothing, () => JSON.stringify(note));
}

const cased = (text: string) => [text, text.toUpperCase(), text.toLowerCase()];

test("a note with a constant or a match of a pattern anywhere near a listed word", () => {
  const texts = [
    ...STRINGS.flatMap(cased),
    ...STRINGS.map((each) => `${each[0]?.toUpperCase()}${each.slice(1)}`),
    ...matching(1_500, PARTS),
  ];
  for (const [turn, text] of [...new Set(texts)].entries()) {
    read(text);
    const own = LISTED[turn % LISTED.length] ?? "";
    for (const listed of ["sore", "chest pain", "a cold", own]) {
      const [first = "", ...rest] = listed.split(" ");
      const last = rest.join(" ");
      read(`${text} ${listed}`);
      read(`${listed} ${text}`);
      read(`${text}${listed}`);
      read(`${listed}${text}`);
      read(`${listed}${text}s`);
      read(`Ok\n${text}\n${listed}`);
      read(`${listed}\n${text}\nOk`);
      read(`${text}\n${listed}\n${text}`);
      read(`${first} ${text} ${last}`);
      read(`${first}${text}${last}`);
      read(`${listed.slice(0, 2)}${text}${listed.slice(2)}`);
      read(`Ok ${text}, ${listed}, ${text} ok`);
    }
  }
});

test("a label or an ID with a constant or a match of a pattern in it", () => {
  const samples = matching(60, ["row", "long run", " easy", "x", "2"]);
  for (const text of new Set([...STRINGS.flatMap(cased), ...samples])) {
    if (!isSessionType(text) && !isPlannedSessionId(text) && !isSportName(text)) continue;
    for (const base of ["row", "Séance dure"]) {
      comparePair(base, text);
      comparePair(base, `${base}${text}`);
      comparePair(`${base} ${text}`, base);
      comparePair(`${text} ${base}`, base);
      comparePair(`${text}${base}`, base);
      comparePair(`${base}${text}a`, `${base}${text}b`);
      comparePair(`${base}${text}${base}`, `${base} ${base}`);
      comparePair(`${base}-${text}`, `${text}-${base}`);
    }
  }
});

test("any two constants are two labels", () => {
  const isLabel = (text: string) => isSportName(text) && text.split(" ").length <= 3;
  const labels = STRINGS.filter((each) => isLabel(each) && !/[\\[(|^$*+?{]/u.test(each));
  expect(labels.length).toBeGreaterThan(20);
  for (const [at, one] of labels.entries()) {
    for (const other of labels.slice(at + 1)) comparePair(one, other);
  }
});

test("a reason with a constant or a match of a pattern in it, or of a length from the source", () => {
  const broken = week({
    today: "wed",
    plan: [
      session("lift", gym, "sat 09:00", 60, "key"),
      session("jog", run, "sat 10:00", 60, "key"),
      session("next", run, "sun", 60, "key"),
    ],
    past: ["jog", "next"].map((type) => {
      const ratings = [{ legs: 9 }, { legs: 9 }, { legs: 9 }];
      return { type, sport: run, tier: "key", ratings } as const;
    }),
    note: "About this week",
  });
  const lengths = NUMBERS.filter((each) => each > 1 && each < 200_000);
  const texts = [
    ...STRINGS.flatMap(cased),
    ...matching(200, ["Invented", " ", "P1", "jog"]),
    ...lengths.flatMap((length) => [-1, 0, 1].map((by) => "x".repeat(length + by))),
  ];
  for (const text of new Set(texts)) {
    for (const why of [text, ` ${text}`, `${text}\n`, `Because ${text} P1`]) {
      for (const reasons of [
        [because("P1 lift jog", why)],
        [because("P1 lift jog", why), because("P2 jog next", "Invented.")],
        [because("P1 lift jog", "Invented."), because("P2 jog next", why)],
      ]) {
        const edits = [{ ...move("next", "sun"), reason: why }];
        const { proposal } = propose("", accepted(), { because: reasons, edits });
        compare(broken, proposal, () =>
          JSON.stringify({ why: why.slice(0, 90), reasons: reasons.length }),
        );
      }
    }
    if (text.length > 5_000) read(`${text} sore`);
    const assume = [giveUp("next")];
    compare({ ...broken, note: text }, propose("", accepted(), { assume }).proposal, () => text);
  }
});

const clock = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}` as TimeOfDay;
const minuteOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

test("a blocked time and a session that start, end, or last as a constant says", () => {
  const times = STRINGS.filter((each) => isTimeOfDay(each)).map(minuteOf);
  const lengths = NUMBERS.filter((each) => Number.isInteger(each) && each > 0 && each < 1_440);
  const marks = new Set([0, 1_439, ...times, ...lengths, ...lengths.map((each) => 1_439 - each)]);
  const minutes = [...marks].flatMap((each) => [each - 1, each, each + 1]);
  const usable = [...new Set(minutes)].filter((each) => each >= 0 && each <= 1_439);
  const spans = usable.flatMap((from, at) =>
    usable.flatMap((to, turn) => (to > from && (at + turn) % 3 === 0 ? [[from, to] as const] : [])),
  );
  const chosen = SITUATIONS.filter(({ proposal }) => proposal.edits.length > 0);
  for (const [index, [from, to]] of spans.entries()) {
    for (let turn = 0; turn < 3; turn += 1) {
      const situation = chosen[(index * 3 + turn) % chosen.length];
      if (situation === undefined) continue;
      const { request, proposal, title } = situation;
      const said = () => `${title}, ${clock(from)} to ${clock(to)}`;
      const at = (index + turn) % request.blocked.length;
      const blocked = request.blocked.map(
        (each, place): BlockedTime =>
          place === at ? { ...each, start: clock(from), end: clock(to) } : each,
      );
      compare({ ...request, blocked }, proposal, said);
      const edits = proposal.edits.map((edit) =>
        edit.kind === "drop" ? edit : { ...edit, start: clock(from) },
      );
      compare(request, { ...proposal, edits }, said);
    }
  }
});

test("a session as long, or as many days ago, as a constant says", () => {
  const minutes = NUMBERS.filter((each) => Number.isInteger(each) && each > 0 && each < 2 ** 31);
  const lengths = [...new Set(minutes.flatMap((each) => [each - 1, each, each + 1]))];
  for (const [index, { request, proposal, title }] of SITUATIONS.entries()) {
    for (const [turn, length] of lengths.entries()) {
      if (length < 1 || (index + turn) % 4 !== 0) continue;
      const long = <T extends { readonly minutes: number }>(each: T): T => ({
        ...each,
        minutes: length,
      });
      const changed = { ...request, logged: request.logged.map(long) };
      compare(changed, proposal, () => `${title}, logged as ${length} minutes`);
      const planned = { ...request, plan: request.plan.map(long) };
      compare(planned, proposal, () => `${title}, planned as ${length} minutes`);
    }
  }
  const days = [
    ...new Set(
      minutes.filter((each) => each < 5_000).flatMap((each) => [each - 1, each, each + 1]),
    ),
  ];
  for (const age of days) {
    // Three ratings of one kind are that old, and three of the other kind are recent.
    for (const [old, recent] of [
      [9, 6],
      [4, 9],
      [10, 5],
    ] as const) {
      const date = (back: number) =>
        new Date(Date.UTC(2026, 1, 25 - back)).toISOString().slice(0, 10) as `20${string}`;
      const logs = [old, recent].flatMap((legs, kind) =>
        [0, 1, 2].map((index) =>
          unplanned("jog", run, date(kind === 0 ? age + index : index), 60, { legs }),
        ),
      );
      const logged = [unplanned("race", run, "wed", 60, { legs: 9 }), ...logs];
      const plan = [session("jog", run, "thu", 60, "key")];
      const request = week({ today: "wed", plan, logged });
      compare(request, nothing, () => `${old} and ${recent}, ${age} days apart`);
    }
  }
});

test("as many of something as a constant says", () => {
  const counts = NUMBERS.filter((each) => Number.isInteger(each) && each > 1 && each <= 400);
  const all = [...new Set(counts.flatMap((each) => [each - 1, each, each + 1]))];
  const request = week({
    today: "wed",
    plan: [
      session("lift", gym, "sat 09:00", 60, "key"),
      session("jog", run, "sat 10:00", 60, "key"),
    ],
    note: "About this week",
  });
  const [example] = week({
    today: "wed",
    plan: [],
    logged: [unplanned("jog", run, "mon", 60)],
  }).logged;
  if (example === undefined) throw new Error("no logged session");
  for (const count of all) {
    const many = <T>(make: (index: number) => T): T[] =>
      Array.from({ length: count }, (_, index) => make(index));
    const reasons = many(() => because("P2 lift jog"));
    for (const exceptions of [
      reasons,
      [...reasons, because("P1 lift jog")],
      [because("P1 lift jog"), ...reasons],
    ]) {
      compare(request, { ...nothing, exceptions }, () => `${count} reasons`);
    }
    const assumptions = [...many((index): Assumption => giveUp(`x-${index}`)), giveUp("lift")];
    compare(request, { ...nothing, assumptions }, () => `${count} assumptions`);
    const opened = [...many(() => open("sun 12:00-13:00", gym)), open("sat 08:00-09:00")];
    const edits = [move("jog", "sat 07:30")];
    compare(request, { ...nothing, edits, assumptions: opened }, () => `${count} opened times`);
    const logs = many((index): LoggedSession => {
      const id = `log-${index}` as LoggedSession["id"];
      return { ...example, id, ratings: { legs: index === 0 ? 0 : 9 } as LoggedSession["ratings"] };
    });
    const race: LoggedSession = { ...example, sessionType: "race" as SessionType };
    for (const logged of [logs, [...logs].reverse(), [race, ...logs]]) {
      compare({ ...request, logged }, nothing, () => `${count} logged sessions`);
    }
  }
});

test("a constant or a match of a pattern in every place of a week that holds a text", () => {
  const samples = matching(20, ["long run", "row", " easy", "2"]);
  const texts = [...new Set([...STRINGS.flatMap(cased), ...samples])];
  for (const [turn, text] of texts.entries()) {
    // Each text meets every other situation, in one place of it.
    for (let at = turn % 2; at < SITUATIONS.length; at += 2) {
      const { title, request, proposal } = SITUATIONS[at] ?? {};
      if (request === undefined || proposal === undefined) continue;
      const place = (Math.floor(turn / 2) + Math.floor(at / 2)) % 5;
      const typed = <T extends { readonly sessionType: SessionType }>(
        each: T,
        index: number,
      ): T => {
        const own = `${each.sessionType} ${text.trim()}`;
        const type = place === 0 ? text : place === 1 ? own : index === 0 ? text : each.sessionType;
        return isSessionType(type) ? { ...each, sessionType: type } : each;
      };
      const sayIt = <T extends { readonly reason: string }>(each: T): T => ({
        ...each,
        reason: text,
      });
      const changed =
        place < 3
          ? {
              request: {
                ...request,
                plan: request.plan.map(typed),
                logged: request.logged.map(typed),
                earlierPlan: request.earlierPlan.map(typed),
              },
              proposal: {
                ...proposal,
                assumptions: proposal.assumptions.map((each, index) =>
                  each.kind === "add-session"
                    ? { ...each, session: typed(each.session, index) }
                    : each,
                ),
              },
            }
          : {
              request:
                place === 3 ? { ...request, note: `${request.note ?? ""} ${text}` } : request,
              proposal: { ...proposal, edits: proposal.edits.map(sayIt) },
            };
      compare(changed.request, changed.proposal, () => `${title}, with ${JSON.stringify(text)}`);
    }
  }
});
