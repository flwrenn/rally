import { expect, test } from "vitest";
import {
  type Assumption,
  checkProposal,
  type LoggedSession,
  type SessionSport,
  type Slot,
  type TimeOfDay,
  type WeekSession,
} from "../index.ts";
import { named, session, slot } from "../scenarios/build.ts";
import { addedSlots, withAddedSlot } from "./assumptions.ts";
import { type GeneratedWeek, generateWeek } from "./generate-week.ts";
import { verdictText } from "./verdict-text.ts";

// The same week told in two ways has one verdict. Each function tells a week
// the other way, or returns nothing when the week has no such part.

const WEEKS = 30_000;

type Retelling = (week: GeneratedWeek) => GeneratedWeek | undefined;

function namesOf({ request, proposal }: GeneratedWeek) {
  const { edits, exceptions, assumptions } = proposal;
  const named = assumptions.flatMap((each) => (each.kind === "add-session" ? [each.session] : []));
  const slots = [
    ...edits.flatMap((edit) => (edit.kind === "drop" ? [] : [edit.slotId])),
    ...named.map((each) => each.slotId),
    ...request.plan.map((each) => each.slotId),
  ];
  const sessions = [
    ...edits.map((edit) => edit.sessionId),
    ...exceptions.map((each) => each.sessionId),
    ...named.map((each) => each.id),
  ];
  return { slots: new Set(slots), sessions: new Set(sessions) };
}

function hasNote({ request }: GeneratedWeek): boolean {
  return (request.note ?? "").trim() !== "";
}

function countOf(week: GeneratedWeek, id: string): number {
  const all = [...week.request.slots, ...addedSlots(week.proposal.assumptions)];
  return all.filter((each) => each.id === id).length;
}

/** A slot of the template that no planned session has can come from the note instead. */
const slotFromNote: Retelling = (week) => {
  if (!hasNote(week)) return undefined;
  const held = new Set(week.request.plan.map((each) => each.slotId));
  const moved = week.request.slots.filter(
    (each) => !held.has(each.id) && countOf(week, each.id) === 1,
  );
  if (moved.length === 0) return undefined;
  const added = moved.map((each): Assumption => ({ kind: "add-slot", slot: each }));
  return {
    request: { ...week.request, slots: week.request.slots.filter((each) => !moved.includes(each)) },
    proposal: { ...week.proposal, assumptions: [...added, ...week.proposal.assumptions] },
  };
};

/** A slot that the note adds can stand in the template instead. */
const slotInTemplate: Retelling = (week) => {
  if (!hasNote(week)) return undefined;
  const { weekStart } = week.request;
  const lastDay = new Date(Date.parse(weekStart) + 6 * 86_400_000).toISOString().slice(0, 10);
  const moved = week.proposal.assumptions.flatMap((each) =>
    each.kind === "add-slot" &&
    countOf(week, each.slot.id) === 1 &&
    each.slot.date >= weekStart &&
    each.slot.date <= lastDay
      ? [each.slot]
      : [],
  );
  if (moved.length === 0) return undefined;
  const { assumptions } = week.proposal;
  return {
    request: { ...week.request, slots: [...week.request.slots, ...moved] },
    proposal: {
      ...week.proposal,
      assumptions: assumptions.filter(
        (each) => each.kind !== "add-slot" || !moved.includes(each.slot),
      ),
    },
  };
};

/**
 * A session that the note gives up might as well not have been planned. Told
 * from the shorter week to the longer one, because the generator seldom gives
 * up a session that nothing else names.
 */
const plannedAndGivenUp: Retelling = (week) => {
  if (!hasNote(week)) return undefined;
  const { request, proposal } = week;
  const [like] = request.plan;
  const [place] = [...request.slots].reverse();
  if (like === undefined || place === undefined) return undefined;
  const id = "given-up-too" as WeekSession["id"];
  const extra: WeekSession = { ...like, id, date: place.date, slotId: place.id };
  return {
    request: { ...request, plan: [extra, ...request.plan] },
    proposal: {
      ...proposal,
      assumptions: [{ kind: "give-up", sessionId: id }, ...proposal.assumptions],
    },
  };
};

/** A slot that the note takes away, and that nothing else names, need not be in the template. */
const removedIsGone: Retelling = (week) => {
  if (!hasNote(week)) return undefined;
  const { slots: wanted } = namesOf(week);
  const removed = week.proposal.assumptions.flatMap((each) =>
    each.kind === "remove-slot" && each.sports === undefined && !wanted.has(each.slotId)
      ? [each.slotId]
      : [],
  );
  const slots = week.request.slots.filter(
    (each) => !removed.includes(each.id) || countOf(week, each.id) !== 1,
  );
  if (slots.length === week.request.slots.length) return undefined;
  return { ...week, request: { ...week.request, slots } };
};

/** A missed session that no edit places might as well not have been planned. */
const missedIsGone: Retelling = (week) => {
  const { sessions } = namesOf(week);
  const done = new Set(week.request.logged.map((log) => log.plannedSessionId));
  const plan = week.request.plan.filter(
    (each) => each.date >= week.request.requestedOn || done.has(each.id) || sessions.has(each.id),
  );
  if (plan.length === week.request.plan.length) return undefined;
  return { ...week, request: { ...week.request, plan } };
};

/** No rule treats one body area unlike another. */
const otherAreas: Retelling = ({ request, proposal }) => ({
  request: {
    ...request,
    logged: request.logged.map((log): LoggedSession => {
      const { breathing, legs, upperBody } = log.ratings;
      const ratings = {
        ...(breathing === undefined ? {} : { legs: breathing }),
        ...(legs === undefined ? {} : { upperBody: legs }),
        ...(upperBody === undefined ? {} : { breathing: upperBody }),
      };
      return { ...log, ratings };
    }),
  },
  proposal,
});

/** Bouldering has no rule of its own, so a sport outside rally's list can stand in for it. */
const otherSport: Retelling = ({ request, proposal }) => {
  const curling = named("curling");
  const swap = <T extends SessionSport>(each: T): T =>
    each.sport === "bouldering" ? { ...each, ...curling } : each;
  const swapSlot = (each: Slot): Slot => ({ ...each, sports: each.sports.map(swap) });
  return {
    request: {
      ...request,
      slots: request.slots.map(swapSlot),
      plan: request.plan.map(swap),
      logged: request.logged.map(swap),
      earlierPlan: request.earlierPlan.map(swap),
    },
    proposal: {
      ...proposal,
      assumptions: proposal.assumptions.map((each): Assumption => {
        if (each.kind === "add-slot") return withAddedSlot(each, swapSlot);
        if (each.kind === "add-session") {
          return withAddedSlot({ ...each, session: swap(each.session) }, swapSlot);
        }
        if (each.kind !== "remove-slot" || each.sports === undefined) return each;
        return { ...each, sports: each.sports.map(swap) };
      }),
    },
  };
};

/** Every time of the week a little later on its own day. */
const laterInTheDay: Retelling = ({ request, proposal }) => {
  const all = [...request.slots, ...addedSlots(proposal.assumptions)];
  const ends = all.map((each) => minutes(each.end));
  const by = Math.min(1439 - Math.max(0, ...ends), 77);
  if (by <= 0) return undefined;
  const shift = (each: Slot): Slot => ({
    ...each,
    start: clock(minutes(each.start) + by),
    end: clock(minutes(each.end) + by),
  });
  return {
    request: { ...request, slots: request.slots.map(shift) },
    proposal: {
      ...proposal,
      assumptions: proposal.assumptions.map((each) => withAddedSlot(each, shift)),
    },
  };
};

function minutes(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
}

function clock(total: number): TimeOfDay {
  const text = (part: number) => String(part).padStart(2, "0");
  return `${text(Math.floor(total / 60))}:${text(total % 60)}` as TimeOfDay;
}

/** A session of a sport that nothing else has, in a slot of its own at a time that nothing else has. */
const stranger: Retelling = ({ request, proposal }) => {
  const taken = [...request.slots, ...addedSlots(proposal.assumptions)];
  const free = taken.every((each) => each.date !== request.requestedOn || each.end <= "22:59");
  if (!free) return undefined;
  const sport = named("quidditch");
  const own = { ...slot("mon-own", "23:00", "23:30", sport), date: request.requestedOn };
  const extra = {
    ...session("own", sport, "mon-own", 30, "supporting"),
    date: request.requestedOn,
  };
  return {
    request: { ...request, slots: [own, ...request.slots], plan: [extra, ...request.plan] },
    proposal,
  };
};

/** A session logged without ratings, of a sport that nothing else has. */
const quietLog: Retelling = ({ request, proposal }) => {
  const [log] = request.logged;
  if (log === undefined) return undefined;
  const quiet: LoggedSession = {
    ...named("quidditch"),
    id: "quiet" as LoggedSession["id"],
    userId: log.userId,
    sessionType: log.sessionType,
    date: request.requestedOn,
    minutes: log.minutes,
    effort: log.effort,
    ratings: {},
  };
  return { request: { ...request, logged: [quiet, ...request.logged] }, proposal };
};

/** The slot that only an added session brings is, for this week, a slot that the note adds. */
const broughtApart: Retelling = ({ request, proposal }) => {
  const assumptions = proposal.assumptions.flatMap((each): Assumption[] => {
    if (each.kind !== "add-session" || each.slot === undefined) return [each];
    const { slot, ...session } = each;
    return [{ kind: "add-slot", slot }, session];
  });
  if (assumptions.length === proposal.assumptions.length) return undefined;
  return { request, proposal: { ...proposal, assumptions } };
};

/** A session that the user can't attend has left the week, so it might as well not be planned. */
const awayIsGone: Retelling = (week) => {
  const { sessions } = namesOf(week);
  const assumed = week.proposal.assumptions.flatMap((each) =>
    each.kind === "skip" ? [each.sessionId] : [],
  );
  const done = new Set(week.request.logged.map((log) => log.plannedSessionId));
  const plan = week.request.plan.filter(
    ({ id, fixed, ...rest }) =>
      !(fixed && "cantAttend" in rest && rest.cantAttend) ||
      done.has(id) ||
      sessions.has(id) ||
      assumed.includes(id),
  );
  if (plan.length === week.request.plan.length) return undefined;
  return { ...week, request: { ...week.request, plan } };
};

/** A session that the user skipped today is lost with its slot, so neither need have been there. */
const plannedAndSkipped: Retelling = (week) => {
  if (!hasNote(week)) return undefined;
  const { request, proposal } = week;
  const [like] = request.plan;
  const [place] = request.slots;
  if (like === undefined || place === undefined) return undefined;
  const date = request.requestedOn;
  const passed: Slot = { ...place, id: "passed" as Slot["id"], date };
  const id = "skipped-too" as WeekSession["id"];
  const extra: WeekSession = { ...like, id, date, slotId: passed.id };
  return {
    request: {
      ...request,
      slots: [passed, ...request.slots],
      plan: [extra, ...request.plan],
    },
    proposal: {
      ...proposal,
      assumptions: [{ kind: "skip", sessionId: id }, ...proposal.assumptions],
    },
  };
};

const RETELLINGS = {
  broughtApart,
  awayIsGone,
  plannedAndSkipped,
  slotFromNote,
  slotInTemplate,
  plannedAndGivenUp,
  removedIsGone,
  missedIsGone,
  otherAreas,
  otherSport,
  laterInTheDay,
  stranger,
  quietLog,
};

test("a week told in another way gets the same verdict", () => {
  const told = new Map<string, number>();
  for (let seed = 2_000_000; seed < 2_000_000 + WEEKS; seed += 1) {
    const week = generateWeek(seed);
    const wanted = verdictText(checkProposal(week.request, week.proposal));
    for (const [name, retell] of Object.entries(RETELLINGS)) {
      const other = retell(week);
      if (other === undefined) continue;
      told.set(name, (told.get(name) ?? 0) + 1);
      const said = verdictText(checkProposal(other.request, other.proposal));
      if (said !== wanted) expect(said, `${name}, week ${seed}`).toBe(wanted);
    }
  }
  for (const name of Object.keys(RETELLINGS)) {
    expect(told.get(name), name).toBeGreaterThan(500);
  }
});
