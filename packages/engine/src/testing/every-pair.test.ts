import { expect, test } from "vitest";
import { checkProposal, type Edit, TIERS, type Tier } from "../index.ts";
import {
  accepted,
  because,
  done,
  drop,
  first,
  giveUp,
  gym,
  move,
  named,
  propose,
  run,
  session,
  skip,
  slot,
  substitute,
  week,
} from "../scenarios/build.ts";
import { bruteForceVerdict } from "./brute-force-checker.ts";
import { verdictText } from "./verdict-text.ts";

// Small worlds, tried in full. The generated weeks cover the rest by chance.

const STATES = ["ahead", "done", "given up", "missed", "skipped"] as const;
const MARKS = [undefined, "fixed", "can't attend"] as const;
const EDITS = [
  (): Edit[] => [],
  (name: string): Edit[] => [drop(name)],
  (name: string): Edit[] => [move(name, "sat-across")],
  (name: string): Edit[] => [move(name, "sat-late")],
  (name: string, own: string): Edit[] => [move(name, own)],
  (name: string): Edit[] => [substitute(name, "sat-across")],
  (name: string): Edit[] => [substitute(name, "sat-late")],
];

// The third slot overlaps the own slots of both sessions, and the fourth is free.
const SLOTS = [
  slot("mon-one", "09:00", "11:00", run),
  slot("mon-two", "12:00", "14:00", run),
  slot("sat-one", "09:00", "11:00", run),
  slot("sat-two", "12:00", "14:00", run),
  slot("sat-across", "10:00", "13:00", run),
  slot("sat-late", "15:00", "17:00", run),
];

test("any two sessions, in any state, with any edit of each", () => {
  type Kind = { tier: Tier; mark: (typeof MARKS)[number]; state: (typeof STATES)[number] };
  const kinds = TIERS.flatMap((tier) =>
    MARKS.flatMap((mark) => STATES.map((state): Kind => ({ tier, mark, state }))),
  );
  for (const first of kinds) {
    for (const second of kinds) {
      const both = [
        { ...first, name: "one", own: first.state === "missed" ? "mon-one" : "sat-one" },
        { ...second, name: "two", own: second.state === "missed" ? "mon-two" : "sat-two" },
      ] as const;
      const request = week({
        today: "sat",
        slots: SLOTS,
        plan: both.map(({ name, own, tier, mark }) => session(name, run, own, 60, tier, mark)),
        logged: both.flatMap(({ name, state }) => (state === "done" ? [done(name)] : [])),
        note: "About this week",
      });
      const assume = both.flatMap(({ name, state }) =>
        state === "given up" ? [giveUp(name)] : state === "skipped" ? [skip(name)] : [],
      );
      for (const editFirst of EDITS) {
        for (const editSecond of EDITS) {
          const edits = [
            ...editFirst(both[0].name, both[0].own),
            ...editSecond(both[1].name, both[1].own),
          ];
          for (const lighter of [false, true]) {
            const { proposal } = propose("", accepted(), { edits, assume, lighter });
            const engine = verdictText(checkProposal(request, proposal));
            const checker = verdictText(bruteForceVerdict(request, proposal));
            if (engine !== checker) {
              expect(engine, JSON.stringify({ first, second, edits, lighter })).toBe(checker);
            }
          }
        }
      }
    }
  }
});

test("a sport named with any letter is the same sport only up to case and accents", () => {
  const ranges = [
    [0x21, 0x24f],
    [0x370, 0x52f],
    [0x5d0, 0x5ea],
    [0x620, 0x64a],
    [0x1e00, 0x1fff],
    [0x2100, 0x214f],
    [0xfb00, 0xfb06],
    [0xff21, 0xff5a],
    [0x900, 0x97f],
    [0xe01, 0xe4f],
    [0x3041, 0x30ff],
    [0x4e00, 0x4e80],
    [0xac00, 0xad00],
    [0xc591, 0xc600],
  ] as const;
  const letters = ranges.flatMap(([from, to]) =>
    Array.from({ length: to - from + 1 }, (_, index) => String.fromCodePoint(from + index)),
  );
  for (const letter of letters.filter((each) => /[^\s\p{C}]/u.test(each))) {
    const plain = letter.normalize("NFKD").replace(/\p{M}/gu, "");
    const code = letter.codePointAt(0) ?? 0;
    // A Hangul syllable is one character made of letters, 28 and 588 apart when they share some.
    const near = [1, 2, 16, 28, 588].map((step) => String.fromCodePoint(code + step));
    const forms = [letter.toUpperCase(), letter.toLowerCase(), plain, "a", "", "-"];
    const others = [...forms, ...near.filter((each) => /[^\s\p{C}]/u.test(each))];
    for (const other of new Set(others)) {
      for (const shape of [(part: string) => `b${part}`, (part: string) => `${part}b`]) {
        const [mine, listed] = [named(shape(letter)), named(shape(other))];
        const request = week({
          today: "wed",
          slots: [slot("tue-pm", "18:00", "19:00", mine), slot("fri-pm", "18:00", "19:00", listed)],
          plan: [session("match", mine, "tue-pm", 60, "supporting")],
        });
        const { proposal } = propose("", accepted(), { edits: [move("match", "fri-pm")] });
        const engine = verdictText(checkProposal(request, proposal));
        const checker = verdictText(bruteForceVerdict(request, proposal));
        if (engine !== checker) expect(engine, `${letter} and ${other}`).toBe(checker);
      }
    }
  }
});

test("a slot next to, inside, around, or across a held one is free only without a shared minute", () => {
  const times = [8, 9, 10, 11, 12, 13];
  const spans = times.flatMap((from) =>
    times.filter((to) => to > from).map((to) => [`${from}`, `${to}`] as const),
  );
  const clock = (hour: string) => `${hour.padStart(2, "0")}:00`;
  for (const [from, to] of spans) {
    for (const [heldFrom, heldTo] of spans) {
      for (const minutes of [60, 120, 180]) {
        const request = week({
          today: "wed",
          slots: [
            slot("tue-pm", "18:00", "21:00", gym),
            slot("thu-free", clock(from), clock(to), gym),
            slot("thu-held", clock(heldFrom), clock(heldTo), run),
            slot("fri-pm", "18:00", "21:00", gym, run),
            slot("sat-am", "09:00", "12:00", run),
          ],
          plan: [
            session("strength", gym, "tue-pm", minutes, "supporting"),
            session("held", run, "thu-held", 60, "key"),
            session("moving", run, "fri-pm", 60, "key"),
          ],
        });
        const edits = [move("moving", "sat-am"), move("strength", "fri-pm")];
        const { proposal } = propose("", accepted(), { edits });
        const isShared = Number(from) < Number(heldTo) && Number(heldFrom) < Number(to);
        const isFree = !isShared && (Number(to) - Number(from)) * 60 >= minutes;
        const { kind, breaks } = checkProposal(request, proposal);
        const title = `${from} to ${to}, held ${heldFrom} to ${heldTo}, ${minutes} minutes`;
        expect([kind, ...breaks.map(({ rule }) => rule)], title).toEqual(
          isFree ? ["accepted"] : ["rejected", "P3"],
        );
      }
    }
  }
});

test("two free slots are room for a missed session only when one of them is long enough", () => {
  const times = [8, 9, 10, 11, 12];
  const spans = times.flatMap((from) => times.filter((to) => to > from).map((to) => [from, to]));
  const clock = (hour = 0) => `${String(hour).padStart(2, "0")}:00`;
  for (const [from = 0, to = 0] of spans) {
    for (const [otherFrom = 0, otherTo = 0] of spans) {
      for (const day of ["thu", "fri"] as const) {
        for (const hours of [1, 2, 3, 4]) {
          const request = week({
            today: "wed",
            slots: [
              slot("tue-pm", "18:00", "22:00", gym),
              slot("thu-one", clock(from), clock(to), gym),
              slot(`${day}-two`, clock(otherFrom), clock(otherTo), gym),
              slot("sat-am", "08:00", "12:00", gym, run),
              slot("sun-am", "08:00", "12:00", run),
            ],
            plan: [
              session("strength", gym, "tue-pm", hours * 60, "supporting"),
              session("moving", run, "sat-am", 60, "key"),
            ],
          });
          const edits = [move("moving", "sun-am"), move("strength", "sat-am")];
          const { proposal } = propose("", accepted(), { edits });
          const { kind, breaks } = checkProposal(request, proposal);
          const isRoom = to - from >= hours || otherTo - otherFrom >= hours;
          const title = `${from} to ${to}, ${day} ${otherFrom} to ${otherTo}, ${hours} hours`;
          expect([kind, ...breaks.map(({ rule }) => rule)], title).toEqual(
            isRoom ? ["accepted"] : ["rejected", "P3"],
          );
        }
      }
    }
  }
});

test("a gym session and a run, whatever their states, tiers, and the order that the note asks for", () => {
  for (const [tierA, tierB] of TIERS.flatMap((a) => TIERS.map((b) => [a, b] as const))) {
    for (const minutes of [30, 60, 100, 700]) {
      for (const isDone of ["neither", "gym", "run"]) {
        for (const other of ["12:00", "13:00", "13:01", "16:00", "16:01", "18:00"]) {
          for (const gymFirst of [true, false]) {
            const early = slot("sat-one", "09:00", "10:40", gymFirst ? gym : run);
            const late = slot("sat-two", other, "23:00", gymFirst ? run : gym);
            const [lift, jog] = gymFirst
              ? (["sat-one", "sat-two"] as const)
              : (["sat-two", "sat-one"] as const);
            const request = week({
              today: "sat",
              slots: [early, late],
              plan: [session("lift", gym, lift, 60, tierA), session("jog", run, jog, 60, tierB)],
              logged:
                isDone === "neither" ? [] : [done(isDone === "gym" ? "lift" : "jog", { minutes })],
              note: "About Saturday",
            });
            for (const orders of [
              [],
              ["strength"],
              ["endurance"],
              ["strength", "endurance"],
            ] as const) {
              const assume = orders.map((first) => {
                return { kind: "order", date: early.date, first } as const;
              });
              const { proposal } = propose("", accepted(), { assume });
              const engine = verdictText(checkProposal(request, proposal));
              const checker = verdictText(bruteForceVerdict(request, proposal));
              if (engine !== checker) expect(engine, `${tierA} ${tierB} ${other}`).toBe(checker);
            }
          }
        }
      }
    }
  }
});

test("three sessions on one day, whatever their order, tiers, and states, and the order asked for", () => {
  const slots = [
    slot("sat-one", "06:00", "07:00", run, gym),
    slot("sat-two", "10:30", "11:30", run, gym),
    slot("sat-three", "15:00", "16:00", run, gym),
  ];
  const names = ["one", "two", "three"] as const;
  const days = [
    [gym, gym, run],
    [gym, run, gym],
    [run, gym, gym],
    [gym, run, run],
    [run, gym, run],
    [run, run, gym],
  ] as const;
  const tiers = TIERS.flatMap((a) => TIERS.flatMap((b) => TIERS.map((c) => [a, b, c] as const)));
  for (const sports of days) {
    for (const own of tiers) {
      for (const carriedOut of [[], ["one"], ["two"], ["three"], ["one", "two", "three"]]) {
        const request = week({
          today: "sat",
          slots,
          plan: names.map((name, index) =>
            session(name, sports[index] ?? run, `sat-${name}`, 60, own[index] ?? "key"),
          ),
          logged: carriedOut.map((name) => done(name)),
          note: "About Saturday",
        });
        for (const orders of [
          [],
          ["strength"],
          ["endurance"],
          ["strength", "strength"],
          ["strength", "endurance"],
        ] as const) {
          for (const reason of [undefined, ...names]) {
            const { proposal } = propose("", accepted(), {
              assume: orders.map((each) => first(each, "sat")),
              because: reason === undefined ? [] : [because("P1", reason)],
            });
            const engine = verdictText(checkProposal(request, proposal));
            const checker = verdictText(bruteForceVerdict(request, proposal));
            if (engine !== checker) {
              const title = JSON.stringify({ sports, own, carriedOut, orders, reason });
              expect(engine, title).toBe(checker);
            }
          }
        }
      }
    }
  }
});
