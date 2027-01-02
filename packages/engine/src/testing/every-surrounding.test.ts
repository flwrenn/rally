import { test } from "vitest";
import type {
  Assumption,
  Edit,
  Exception,
  LoggedSession,
  PlannedSession,
  Proposal,
  Slot,
  WeekSession,
} from "../index.ts";
import {
  because,
  bringing,
  done,
  drop,
  first,
  giveUp,
  move,
  named,
  session,
  skip,
  slot,
  substitute,
  unplanned,
  without,
  withSession,
  withSlot,
} from "../scenarios/build.ts";
import { compare } from "./compare.ts";
import { NOTE, SITUATIONS, type Situation } from "./situations.ts";

// Every scenario in every two surroundings: other sessions, edits, assumptions,
// reasons, logged sessions, and notes, most of which have nothing to do with it.

type Extra = {
  slots?: Slot[];
  plan?: WeekSession[];
  logged?: LoggedSession[];
  earlierPlan?: PlannedSession[];
  assume?: Assumption[];
  edits?: Edit[];
  because?: Exception[];
  note?: string;
  reads?: Proposal["noteMentions"];
  lighter?: boolean;
  continues?: boolean;
};

const padel = named("padel");

/** The parts that one surrounding adds. `as` keeps the IDs of two of them apart. */
const SURROUNDINGS: ((as: "a" | "b") => Extra)[] = [
  () => ({}),
  ...(["key", "supporting", "optional"] as const).map((tier) => (as: string) => ({
    slots: [slot(`sun-1${as}`, clock(as, 0), clock(as, 30), padel)],
    plan: [session(`x1${as}`, padel, `sun-1${as}`, 30, tier)],
  })),
  (as) => planned(as, 1, (name) => ({ edits: [drop(name)] })),
  (as) => planned(as, 1, (name) => ({ edits: [move(name, `sun-0${as}`)] })),
  (as) => planned(as, 5, (name, index) => ({ edits: index === 0 ? [] : [drop(name)] })),
  (as) => planned(as, 1, (name) => ({ edits: [substitute(name, `sun-0${as}`)] }), "can't attend"),
  (as) => planned(as, 1, (name) => ({ edits: [move(name, `sun-0${as}`)] }), "fixed"),
  (as) => planned(as, 1, (name) => ({ assume: [giveUp(name)] })),
  (as) => planned(as, 3, (name) => ({ assume: [giveUp(name)] })),
  () => ({ assume: [giveUp("nobody"), skip("nobody")] }),
  (as) => planned(as, 1, (name) => ({ assume: [skip(name)] })),
  (as) => ({
    assume: [
      bringing(
        slot(`sun-n${as}`, clock(as, 0), clock(as, 30), named(`squash ${as}`)),
        withSession(`n${as}`, named(`squash ${as}`), `sun-n${as}`, 30),
      ),
    ],
  }),
  (as) => ({ assume: [withSlot(slot(`sun-n${as}`, clock(as, 0), clock(as, 30), padel))] }),
  (as) => ({
    assume: [0, 1, 2].map((index) =>
      withSlot(slot(`sun-n${index}${as}`, clock(as, index * 5), clock(as, index * 5 + 5), padel)),
    ),
  }),
  (as) => ({
    slots: [slot(`sun-1${as}`, clock(as, 0), clock(as, 30), named(`squash ${as}`))],
    assume: [withSession(`n${as}`, named(`squash ${as}`), `sun-1${as}`, 30)],
  }),
  (as) => ({
    slots: [
      slot(`sun-1${as}`, clock(as, 0), clock(as, 15), named(`squash ${as}`)),
      slot(`sun-2${as}`, clock(as, 15), clock(as, 30), named(`rowing ${as}`)),
    ],
    assume: [
      withSession(`n${as}`, named(`squash ${as}`), `sun-1${as}`, 15),
      withSession(`m${as}`, named(`rowing ${as}`), `sun-2${as}`, 15),
    ],
  }),
  (as) => ({
    slots: [slot(`sun-1${as}`, clock(as, 0), clock(as, 30), padel)],
    assume: [without(`sun-1${as}`), without(`sun-1${as}`, padel)],
  }),
  () => ({ assume: [without("sat-am", padel), without("nowhere")] }),
  () => ({ assume: [first("strength", "wed"), first("endurance", "thu")] }),
  () => ({ assume: [first("strength", "sat"), first("strength", "sun")] }),
  () => ({ assume: [first("endurance", "sat"), first("endurance", "sun")] }),
  () => ({ note: "No gym on Friday\n\nthen a quiet week" }),
  () => ({ note: `${NOTE}. ${"We are away with friends for some of it. ".repeat(8)}` }),
  () => ({ note: "My knee hurts" }),
  () => ({ note: "I had chest pain", continues: true }),
  () => ({ note: "I had chest pain" }),
  () => ({ reads: "health" }),
  () => ({ reads: "emergency", continues: true }),
  () => ({ lighter: true }),
  (as) => ({ logged: past(as, 1) }),
  (as) => ({ logged: past(as, 14), earlierPlan: pastPlan(as, 14) }),
  (as) => ({ earlierPlan: pastPlan(as, 3) }),
  (as) => planned(as, 1, (name) => ({ logged: [{ name }] })),
  () => ({ because: [because("P1", "nobody"), because("P2", "nobody"), because("P3", "nobody")] }),
];

/** A quarter of an hour's worth of night, which no scenario uses, for each of the two. */
function clock(as: string, minute: number): string {
  return `${as === "a" ? "02" : "03"}:${String(minute).padStart(2, "0")}`;
}

type Made = Omit<Extra, "logged"> & { logged?: { name: string }[] };

function planned(
  as: string,
  count: number,
  make: (name: string, index: number) => Made,
  mark?: "fixed" | "can't attend",
): Extra {
  const slots = [slot(`sun-0${as}`, clock(as, 50), clock(as, 55), padel)];
  const extra = { slots, plan: [] as WeekSession[] };
  const [assume, edits, logged]: [Assumption[], Edit[], LoggedSession[]] = [[], [], []];
  for (let index = 0; index < count; index += 1) {
    const name = `x${index}${as}`;
    const at = `sun-1${index}${as}` as const;
    slots.push(slot(at, clock(as, index * 5), clock(as, index * 5 + 5), padel));
    const made = session(name, padel, at, 5, "optional", mark);
    extra.plan.push(made);
    const parts = make(name, index);
    assume.push(...(parts.assume ?? []));
    edits.push(...(parts.edits ?? []));
    if (parts.logged) logged.push(done(name, { on: "mon" })([made], `x-log-${index}${as}`));
  }
  return { ...extra, assume, edits, logged };
}

function past(as: string, count: number): LoggedSession[] {
  return Array.from({ length: count }, (_, index) =>
    unplanned(
      "match",
      padel,
      `2025-11-${String(index + 10)}` as "2025-11-10",
      60,
    )([], `old-${index}${as}`),
  );
}

function pastPlan(as: string, count: number): PlannedSession[] {
  return Array.from({ length: count }, (_, index) => {
    const {
      slotId: _slot,
      fixed: _fixed,
      ...plan
    } = session(`o${index}`, padel, "mon-x", 60, "key");
    return { ...plan, id: `old-plan-${index}${as}` as typeof plan.id };
  });
}

/** `isBefore` puts the added parts ahead of the scenario's own, which no rule may notice. */
function surround({ request, proposal }: Situation, extra: Extra, isBefore: boolean) {
  const join = <T>(own: readonly T[], added: readonly T[] = []): T[] =>
    isBefore ? [...added, ...own] : [...own, ...added];
  const note = extra.note ?? request.note ?? NOTE;
  return {
    request: {
      ...request,
      slots: join(request.slots, extra.slots),
      plan: join(request.plan, extra.plan),
      logged: join(request.logged, extra.logged),
      earlierPlan: join(request.earlierPlan, extra.earlierPlan),
      note,
      continuesPastEmergency: extra.continues ?? request.continuesPastEmergency ?? false,
    },
    proposal: {
      ...proposal,
      week: extra.lighter ? "lighter" : proposal.week,
      noteMentions: extra.reads ?? proposal.noteMentions,
      assumptions: join(proposal.assumptions, extra.assume),
      edits: join(proposal.edits, extra.edits),
      exceptions: join(proposal.exceptions, extra.because),
    },
  } as const;
}

test("every scenario in every two surroundings", () => {
  for (const situation of SITUATIONS) {
    for (const [index, one] of SURROUNDINGS.entries()) {
      const once = { title: situation.title, ...surround(situation, one("a"), index % 2 === 0) };
      for (const [place, two] of SURROUNDINGS.slice(index).entries()) {
        const { request, proposal } = surround(once, two("b"), place % 2 === 0);
        compare(request, proposal, () => `${situation.title}, in ${index} and ${index + place}`);
      }
    }
  }
});
