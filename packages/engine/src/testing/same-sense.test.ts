import { expect, test } from "vitest";
import {
  type Assumption,
  checkProposal,
  type Edit,
  type LoggedSession,
  type PlannedSession,
  type PlannedSessionId,
  type SessionSport,
  type SessionType,
  type Slot,
  type SlotId,
  type Verdict,
} from "../index.ts";
import { named } from "../scenarios/build.ts";
import { type GeneratedWeek, generateWeek } from "./generate-week.ts";
import { verdictText } from "./verdict-text.ts";

// IDs, labels, and notes swapped for ones that are easy to confuse, one for
// one, and parts added that say nothing new. The verdict has to stay the same.

const WEEKS = 14_000;

const IDS = [
  ...["a", "A", "á", "a\u0301", "à", "ａ", "а", "ä", "aa", "a1", "a01", "a10", "ab", "ba"],
  ...["1", "01", "001", "10", "100", "1e1", "1.0", "-1", "+1", "0x1", "0", "-0", "２"],
  ...["null", "undefined", "true", "NaN", "constructor", "__proto__", "toString", "length"],
  ...["a.b", "a*", "a+", "(a)", "[a]", "a|b", "^a$", "a\\b", "a/b", "a,b", "a;b", "a:b", "a'b"],
  ...['a"b', "😀", "😀😀", "%s", "$&", "session", "slot", "id", "-", "_", ".", "x".repeat(300)],
] as const;

const TYPES = [
  ...["gym", "bouldering", "trail running", "trail-running", "run", "running", "climb", "other"],
  ...["row", "rows", "rowing", "row row", "the row", "row 1", "row 10", "row 01", "r.o.w", "row!"],
  ...["row (a)", "row (b)", "row [a]", "row.*", "row|run", "^row", "row$", "row\\", "a row", "wor"],
  ...[
    "cœur",
    "coeur",
    "straße",
    "strasse",
    "søvn",
    "sovn",
    "ﬁt",
    "fit",
    "vo₂",
    "vo2",
    "야구",
    "양궁",
  ],
  ...[
    "upper body",
    "lower body",
    "easy",
    "hard",
    "key",
    "optional",
    "rest",
    "race",
    "pain",
    "1",
    "2",
  ],
  ...["🚣", "🏊", "constructor", "__proto__", "toString", "x".repeat(200), `${"x".repeat(200)}y`],
] as const;

const NAMES = [
  ...["running", "weightlifting", "gym class", "gymnastics", "trail run", "boulder", "climbing"],
  ...["water polo", "waterpolo", "polo water", "water", "ski", "ski touring", "touring", "tennis"],
  ...["table tennis", "padel", "padel tennis", "야구", "양궁", "теннис", "бокс", "🚣", "🏊", "5x5"],
  ...["constructor", "toString", "x".repeat(200), `${"x".repeat(200)}y`, "ju-jitsu", "ju jitsu"],
] as const;

const NOTES = {
  nothing: [
    ...[
      "No gym this week",
      ".",
      "🙂",
      "?",
      "0",
      "ok",
      "Free on Sunday",
      "Pas de course jeudi",
      "x",
    ],
    ...[
      "I'll paint the hall",
      "Travaux à la maison",
      "see https://example.org/a?b=c",
      "-",
      "\\",
      "%",
    ],
    ...[
      "no gym ".repeat(400),
      "ligne\nligne\nligne",
      "null",
      "undefined",
      "false",
      "[]",
      "天气很冷",
    ],
  ],
  health: ["My knee hurts", "malade", "a cold", "GRIPPE!", "shin-splints", "pas mal", "flu? no"],
  emergency: ["Chest pain", "un malaise", "can't breathe", "Sore, and chest  pain", "évanoui"],
} as const;

type Told = { week: GeneratedWeek; back?: (verdict: Verdict) => Verdict };
type Retelling = (week: GeneratedWeek, seed: number) => Told | undefined;

/** Gives each different key its own item of a pool, starting anywhere in it. */
function assign(pool: readonly string[], start: number) {
  const given = new Map<string, string>();
  const to = (key: string): string => {
    const known = given.get(key);
    if (known !== undefined) return known;
    const turn = given.size;
    const item = pool[(start + turn) % pool.length] ?? "z";
    const value = turn < pool.length ? item : `${item}~${turn}`;
    given.set(key, value);
    return value;
  };
  const from = (value: string): string =>
    [...given].find(([, each]) => each === value)?.[0] ?? `not given: ${value}`;
  return { to, from };
}

function mapWeek(
  { request, proposal }: GeneratedWeek,
  change: {
    sessionId?: (id: string) => string;
    slotId?: (id: string) => string;
    sport?: (sport: SessionSport) => SessionSport;
    type?: (type: string) => string;
  },
): GeneratedWeek {
  const sessionId = (id: PlannedSessionId) => (change.sessionId?.(id) ?? id) as PlannedSessionId;
  const slotId = (id: SlotId) => (change.slotId?.(id) ?? id) as SlotId;
  const sport = <T extends SessionSport>(each: T): T => ({
    ...each,
    ...(change.sport?.({ ...each }) ?? {}),
  });
  const typed = <T extends SessionSport & { readonly sessionType: SessionType }>(each: T): T => ({
    ...sport(each),
    sessionType: (change.type?.(each.sessionType) ?? each.sessionType) as SessionType,
  });
  const slot = (each: Slot): Slot => ({
    ...each,
    id: slotId(each.id),
    sports: each.sports.map((one) => onlySport(sport(one))),
  });
  const assumption = (each: Assumption): Assumption => {
    switch (each.kind) {
      case "give-up":
      case "skip":
        return { ...each, sessionId: sessionId(each.sessionId) };
      case "remove-slot": {
        const removed = { ...each, slotId: slotId(each.slotId) };
        if (each.sports === undefined) return removed;
        return { ...removed, sports: each.sports.map((one) => onlySport(sport(one))) };
      }
      case "add-slot":
        return { ...each, slot: slot(each.slot) };
      case "add-session": {
        const { session } = each;
        const ids = { id: sessionId(session.id), slotId: slotId(session.slotId) };
        const named = { ...each, session: { ...typed(session), ...ids } };
        return each.slot === undefined ? named : { ...named, slot: slot(each.slot) };
      }
      case "order":
        return each;
    }
  };
  return {
    request: {
      ...request,
      slots: request.slots.map(slot),
      plan: request.plan.map((each) => ({
        ...typed(each),
        id: sessionId(each.id),
        slotId: slotId(each.slotId),
      })),
      earlierPlan: request.earlierPlan.map((each) => ({ ...typed(each), id: sessionId(each.id) })),
      logged: request.logged.map((each) => {
        const log = typed(each);
        const { plannedSessionId } = each;
        if (plannedSessionId === undefined) return log;
        return { ...log, plannedSessionId: sessionId(plannedSessionId) };
      }),
    },
    proposal: {
      ...proposal,
      edits: proposal.edits.map(
        (edit): Edit =>
          edit.kind === "drop"
            ? { ...edit, sessionId: sessionId(edit.sessionId) }
            : { ...edit, sessionId: sessionId(edit.sessionId), slotId: slotId(edit.slotId) },
      ),
      exceptions: proposal.exceptions.map((each) => ({
        ...each,
        sessionId: sessionId(each.sessionId),
      })),
      assumptions: proposal.assumptions.map(assumption),
    },
  };
}

function onlySport({ sport, sportName }: SessionSport): SessionSport {
  return sport === "other" ? { sport, sportName } : { sport };
}

const foldOf = (label: string) =>
  label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/gu, "")
    .toLowerCase();

/** What the week itself calls something else: its dates, times, labels, rules, and tiers. */
function wordsOf({ request, proposal }: GeneratedWeek): string[] {
  const dates = Array.from({ length: 7 }, (_, day) =>
    new Date(Date.parse(request.weekStart) + day * 86_400_000).toISOString().slice(0, 10),
  );
  const labels = [...request.plan, ...request.logged].flatMap(({ sessionType, sportName }) => [
    sessionType,
    sportName ?? "gym",
  ]);
  return [
    ...["L1", "L3", "L4", "L5", "P1", "P2", "P3", "key", "supporting", "optional", "fixed"],
    ...["drop", "move", "substitute", "give-up", "remove-slot", "order", "strength", "endurance"],
    ...["gym", "trail-running", "bouldering", "other", "legs", "breathing", "health", "lighter"],
    ...["monday", "sat", "sunday", "today", "nothing", "null", "undefined", "true", "false"],
    ...dates,
    ...request.slots.flatMap(({ date, start, end }) => [
      start,
      `${date}T${start}`,
      `${start}-${end}`,
    ]),
    ...labels,
    ...proposal.edits.map(({ reason }) => reason),
  ];
}

/** Session IDs and slot IDs come from one pool, so the two kinds also share IDs. */
const confusableIds: Retelling = (week, seed) => {
  const own = [...new Set(wordsOf(week).map((word) => word.replace(/\s+/gu, "-")))];
  const pool = seed % 2 === 0 ? IDS : own.filter((word) => word !== "");
  const sessions = assign(pool, seed);
  const slots = assign(pool, seed * 7);
  const { request, proposal } = mapWeek(week, { sessionId: sessions.to, slotId: slots.to });
  // A logged session has an ID of its own kind, which may read like any of the others.
  const others = [...request.plan, ...request.slots, ...request.earlierPlan].map(({ id }) => id);
  const logged = request.logged.map((log, index) => {
    const id = others[index] ?? `log-${index}`;
    return { ...log, id: id as string as typeof log.id };
  });
  return {
    week: { request: { ...request, logged }, proposal },
    back: (verdict) => ({
      ...verdict,
      breaks: verdict.breaks.map(({ rule, sessionIds }) => ({
        rule,
        sessionIds: sessionIds.map((id) => sessions.from(id) as PlannedSessionId),
      })),
    }),
  };
};

const confusableTypes: Retelling = (week, seed) => {
  const types = assign(TYPES, seed);
  return { week: mapWeek(week, { type: (type) => types.to(foldOf(type)) }) };
};

const confusableNames: Retelling = (week, seed) => {
  const names = assign(NAMES, seed);
  return {
    week: mapWeek(week, {
      sport: (sport) =>
        sport.sport === "other" ? named(names.to(foldOf(sport.sportName))) : onlySport(sport),
    }),
  };
};

/** The words of a note count only for what they mention. */
const otherNote: Retelling = ({ request, proposal }, seed) => {
  if ((request.note ?? "").trim() === "") return undefined;
  const { noteMentions } = checkProposal(
    { ...request, continuesPastEmergency: true },
    { ...proposal, noteMentions: "nothing" },
  );
  const notes = NOTES[noteMentions];
  return { week: { request: { ...request, note: notes[seed % notes.length] ?? "." }, proposal } };
};

/** It does not matter which of the two signals finds what the note mentions. */
const otherSignal: Retelling = (week) => {
  if ((week.request.note ?? "").trim() === "") return undefined;
  const { noteMentions } = checkProposal(week.request, week.proposal);
  return {
    week: {
      request: { ...week.request, note: "No gym this week" },
      proposal: { ...week.proposal, noteMentions },
    },
  };
};

/** Saying the same thing twice, and naming what does not exist, adds nothing. */
const saidAgain: Retelling = ({ request, proposal }, seed) => {
  const again = proposal.assumptions.filter(({ kind }) =>
    ["give-up", "skip", "remove-slot", "order"].includes(kind),
  );
  const nobody = "nobody" as PlannedSessionId;
  const nowhere = "nowhere-at-all" as SlotId;
  const empty: Assumption[] = [
    { kind: "give-up", sessionId: nobody },
    { kind: "skip", sessionId: nobody },
    { kind: "remove-slot", slotId: nowhere },
    { kind: "remove-slot", slotId: request.slots[0]?.id ?? nowhere, sports: [] },
    { kind: "remove-slot", slotId: request.slots[0]?.id ?? nowhere, sports: [named("quidditch")] },
  ];
  const reasons = (["P1", "P2", "P3"] as const).map((rule) => {
    return { rule, sessionId: nobody, why: `reason ${seed}` };
  });
  return {
    week: {
      request,
      proposal: {
        ...proposal,
        assumptions: [...empty, ...proposal.assumptions, ...again],
        exceptions: [...reasons, ...proposal.exceptions, ...proposal.exceptions],
      },
    },
  };
};

/** A session that is missed, skipped, or given up is lost, whether or not the proposal says that it drops it. */
const lostIsDropped: Retelling = ({ request, proposal }) => {
  const hasNote = (request.note ?? "").trim() !== "";
  const done = new Set(request.logged.map((log) => log.plannedSessionId));
  const edited = new Set(proposal.edits.map((edit) => edit.sessionId));
  const assumed = (kind: "give-up" | "skip") =>
    new Set(
      proposal.assumptions.flatMap((each) =>
        hasNote && each.kind === kind ? [each.sessionId] : [],
      ),
    );
  const [givenUp, skipped] = [assumed("give-up"), assumed("skip")];
  const lost = request.plan.filter(
    ({ id, date }) =>
      !done.has(id) &&
      !edited.has(id) &&
      (givenUp.has(id) ||
        date < request.requestedOn ||
        (date === request.requestedOn && skipped.has(id))),
  );
  if (lost.length === 0) return undefined;
  const drops = lost.map(
    ({ id }): Edit => ({ kind: "drop", sessionId: id, reason: "It is lost." }),
  );
  return { week: { request, proposal: { ...proposal, edits: [...proposal.edits, ...drops] } } };
};

const SIZES = [1, 7, 15, 40];

/** However long the record is, sessions that have nothing to do with the week change nothing. */
const longRecord: Retelling = ({ request, proposal }, seed) => {
  const [example] = request.logged;
  if (example === undefined) return undefined;
  const { userId, minutes, effort, ratings } = example;
  const size = SIZES[seed % SIZES.length] ?? 1;
  const old = Array.from({ length: size }, (_unused, index): LoggedSession => {
    const date = new Date(Date.parse(request.weekStart) - (40 + index) * 86_400_000);
    return {
      ...named("quidditch"),
      ...{ userId, minutes, effort, ratings },
      id: `old-${index}` as typeof example.id,
      date: date.toISOString().slice(0, 10) as typeof example.date,
      sessionType: `match ${index % 4}` as SessionType,
    };
  });
  const plans = old.map(
    ({ date, sessionType, minutes, userId }, index): PlannedSession => ({
      ...{ date, sessionType, minutes, userId, ...named("quidditch") },
      id: `old-plan-${index}` as PlannedSessionId,
      tier: "key" as const,
      confirmation: { kind: "entered" } as const,
    }),
  );
  const around = <T>(own: readonly T[], extra: readonly T[]): T[] => {
    if (seed % 3 === 0) return [...extra, ...own];
    if (seed % 3 === 1) return [...own, ...extra];
    return [...extra.slice(size >> 1), ...own, ...extra.slice(0, size >> 1)];
  };
  return {
    week: {
      request: {
        ...request,
        logged: around(request.logged, old),
        earlierPlan: around(request.earlierPlan, plans),
      },
      proposal,
    },
  };
};

/** Every field that an object of another kind has, with a value that would mean something there. */
const strayFields: Retelling = ({ request, proposal }, seed) => {
  const [slot] = request.slots;
  const [session] = request.plan;
  if (slot === undefined || session === undefined) return undefined;
  const empty = seed % 2 === 0;
  const anySlot = empty ? null : slot.id;
  const anySession = empty ? null : session.id;
  const place = { slotId: anySlot, slot: empty ? null : slot };
  const person = { sessionId: anySession, session: empty ? null : session };
  const marks = { fixed: !empty, cantAttend: true, state: "done", wasMissed: true, isNew: true };
  const meaning = { sports: empty ? null : slot.sports, date: slot.date, first: "strength" };
  // The own fields come last, so they keep their values.
  const stray = <T extends object>(each: T, ...extra: object[]): T =>
    Object.assign({}, ...extra, each) as T;
  return {
    week: {
      request: stray(
        {
          ...request,
          slots: request.slots.map((each) => stray(each, person, { tier: "key", minutes: 1 })),
          plan: request.plan.map((each) =>
            each.fixed ? each : stray(each, { cantAttend: seed % 3 > 0, ratings: { legs: 10 } }),
          ),
          earlierPlan: request.earlierPlan.map((each) => stray(each, place, marks)),
          logged: request.logged.map((each) =>
            stray(each, place, marks, { tier: empty ? "key" : "optional", start: "09:00" }),
          ),
        },
        { proposal, edits: proposal.edits, today: slot.date, week: "lighter" },
      ),
      proposal: {
        ...stray(proposal, { note: "chest pain", breaks: [], kind: "accepted", requestedOn: null }),
        edits: proposal.edits.map((each) =>
          stray(each, place, { rule: "P1", why: "x", date: slot.date, tier: "key", minutes: 1 }),
        ),
        exceptions: proposal.exceptions.map((each) =>
          stray(each, { sessionIds: [anySession], slotId: anySlot, kind: "drop", reason: "" }),
        ),
        assumptions: proposal.assumptions.map((each): Assumption => {
          // Its sports mean something in this one, and so does their absence.
          if (each.kind === "remove-slot") return stray(each, person, { first: "strength" });
          if (each.kind !== "add-session") return stray(each, place, person, meaning);
          const joining = stray(each.session, marks, meaning, {
            tier: "key",
            ratings: { legs: 10 },
          });
          return { ...stray(each, { slotId: anySlot }, person, meaning), session: joining };
        }),
      },
    },
  };
};

/** Reasons are for a person to read. Only a blank one counts for something. */
const talkative: Retelling = (week, seed) => {
  const { request, proposal } = week;
  const words = [...wordsOf(week), ...request.plan.map(({ id }) => id)];
  const sessions = proposal.edits.map(({ sessionId }) => sessionId);
  const say = (turn: number) => {
    const word = (step: number) => words[(seed + turn * step) % words.length] ?? "it";
    const id = sessions[turn % Math.max(1, sessions.length)] ?? "it";
    const rule = `P${1 + ((seed + turn) % 3)}`;
    return [
      `Breaks ${rule}, but ${word(3)} is full`,
      `${rule}: ${id} and ${word(7)}`,
      `Not ${rule}`,
      `${word(5)}`,
      `${id}`,
      `Does not break P1, P2, or P3.`,
      `${rule}\n${word(11)}?`,
    ][(seed + turn) % 7];
  };
  return {
    week: {
      request,
      proposal: {
        ...proposal,
        edits: proposal.edits.map((edit, turn) => ({
          ...edit,
          reason: turn % 5 === 4 ? " " : (say(turn) ?? ""),
        })),
        exceptions: proposal.exceptions.map((each, turn) => ({
          ...each,
          why: each.why.trim() === "" ? each.why : (say(turn + 1) ?? "x"),
        })),
      },
    },
  };
};

/** The same words in two places are no link between them. */
const sameWords: Retelling = (week, seed) => {
  const { request, proposal } = week;
  const note = (request.note ?? "").trim() === "" ? undefined : request.note;
  const [edit] = proposal.edits;
  const words = [
    note,
    note?.trim(),
    note?.toUpperCase(),
    edit?.reason,
    request.plan[0]?.sessionType,
    proposal.exceptions[0]?.why,
  ].filter((each) => each !== undefined && each.trim() !== "");
  const said = words[seed % Math.max(1, words.length)];
  if (said === undefined) return undefined;
  return {
    week: {
      request,
      proposal: {
        ...proposal,
        edits: proposal.edits.map((each) => ({ ...each, reason: said })),
        exceptions: proposal.exceptions.map((each) => ({
          ...each,
          why: each.why.trim() === "" ? each.why : said,
        })),
      },
    },
  };
};

/** A note may name anything of the week. The assumptions say what it means, and the engine does not. */
const wordyNote: Retelling = (week, seed) => {
  const { request, proposal } = week;
  if ((request.note ?? "").trim() === "") return undefined;
  const words = wordsOf(week);
  const picked = [1, 3, 5, 7].map((step) => words[(seed * step) % words.length] ?? "it");
  const { noteMentions } = checkProposal(
    { ...request, note: picked.join(" "), continuesPastEmergency: true },
    { ...proposal, noteMentions: "nothing" },
  );
  if (noteMentions !== "nothing") return undefined;
  const mentioned = checkProposal(
    { ...request, continuesPastEmergency: true },
    { ...proposal, noteMentions: "nothing" },
  ).noteMentions;
  const said = { nothing: "ok", health: "sore", emergency: "fainted" }[mentioned];
  // Now and then the note is one of those words and nothing else.
  if (mentioned === "nothing" && seed % 3 === 0 && (picked[0] ?? "").trim() !== "") {
    return { week: { request: { ...request, note: picked[0] ?? "it" }, proposal } };
  }
  return { week: { request: { ...request, note: `${picked.join(" ")}, ${said}` }, proposal } };
};

const RETELLINGS = {
  confusableIds,
  confusableTypes,
  confusableNames,
  otherNote,
  otherSignal,
  saidAgain,
  lostIsDropped,
  longRecord,
  strayFields,
  talkative,
  sameWords,
  wordyNote,
};

test("a week with confusable IDs, labels, and notes gets the same verdict", () => {
  const told = new Map<string, number>();
  for (let seed = 3_000_000; seed < 3_000_000 + WEEKS; seed += 1) {
    const week = generateWeek(seed);
    const wanted = verdictText(checkProposal(week.request, week.proposal));
    for (const [name, retell] of Object.entries(RETELLINGS)) {
      const other = retell(week, seed);
      if (other === undefined) continue;
      told.set(name, (told.get(name) ?? 0) + 1);
      const verdict = checkProposal(other.week.request, other.week.proposal);
      const said = verdictText(other.back?.(verdict) ?? verdict);
      if (said !== wanted) expect(said, `${name}, week ${seed}`).toBe(wanted);
    }
  }
  for (const name of Object.keys(RETELLINGS)) {
    expect(told.get(name), name).toBeGreaterThan(5_000);
  }
});
