import { expect, test } from "vitest";
import {
  type CalendarDate,
  checkProposal,
  type Instant,
  type PlannedSessionId,
  type Proposal,
  type ReplanRequest,
  type SessionType,
  type SlotId,
  type UserId,
} from "../index.ts";
import { SCENARIOS } from "../scenarios/index.ts";
import { withAddedSlot } from "./assumptions.ts";
import { type GeneratedWeek, generateWeek } from "./generate-week.ts";
import { verdictText } from "./verdict-text.ts";

// Changes that no rule may notice. A verdict that differs means that a rule
// reads something it has no reason to read.

const WEEKS = 8_000;

const WORDS = [
  ...[
    "upper body",
    "lower body",
    "legs",
    "easy",
    "hard",
    "recovery",
    "rest",
    "race",
    "test",
    "long",
  ],
  ...[
    "key",
    "optional",
    "supporting",
    "fixed",
    "run",
    "gym",
    "climb",
    "strength",
    "endurance",
    "note",
  ],
  ...[
    "warm-up",
    "stretching",
    "yoga",
    "mobility",
    "core",
    "cardio",
    "pain",
    "injury",
    "chest pain",
  ],
  ...["interval", "tempo", "alone", "club", "group", "evening", "morning", "new", "done", "missed"],
] as const;
const DAYS_LATER = [7, 28, 364, 371, 3654, -1092];

type Change = (generated: GeneratedWeek, seed: number) => GeneratedWeek;

const word = (seed: number) => WORDS[Math.abs(seed) % WORDS.length] ?? "rest";

/** The same words in front of every type keep equal types equal and different ones apart. */
const relabel: Change = ({ request, proposal }, seed) => {
  const typed = <T extends { readonly sessionType: SessionType }>(session: T): T => ({
    ...session,
    sessionType: `${word(seed)} ${session.sessionType}` as SessionType,
  });
  return {
    request: {
      ...request,
      plan: request.plan.map(typed),
      logged: request.logged.map(typed),
      earlierPlan: request.earlierPlan.map(typed),
    },
    proposal: {
      ...proposal,
      assumptions: proposal.assumptions.map((each) =>
        each.kind === "add-session" ? { ...each, session: typed(each.session) } : each,
      ),
    },
  };
};

/** What a session cost, who logged it, when it was confirmed, and why it is edited. */
const redescribe: Change = ({ request, proposal }, seed) => {
  const owned = <T extends { readonly userId: UserId }>(each: T, index: number): T => ({
    ...each,
    userId: `user-${(seed + index) % 3}` as UserId,
  });
  const confirmed = <T extends object>(each: T, index: number): T => ({
    ...each,
    confirmation:
      (seed + index) % 2 === 0
        ? { kind: "entered" }
        : {
            kind: "confirmed",
            confirmedAt: `20${40 + (index % 9)}-12-31T23:59:59.999Z` as Instant,
          },
  });
  return {
    request: {
      ...request,
      plan: request.plan.map(owned).map(confirmed),
      earlierPlan: request.earlierPlan.map(owned).map(confirmed),
      logged: request.logged
        .map(owned)
        .map((log, index) => ({ ...log, effort: ((seed + index) % 11) as typeof log.effort })),
    },
    proposal: {
      ...proposal,
      edits: proposal.edits.map((edit, index) => ({ ...edit, reason: word(seed + index) })),
      exceptions: proposal.exceptions.map((each, index) => ({
        ...each,
        why: each.why.trim() === "" ? "" : word(seed + index),
      })),
    },
  };
};

const reorder: Change = ({ request, proposal }) => ({
  request: {
    ...request,
    slots: [...request.slots].reverse(),
    plan: [...request.plan].reverse(),
    logged: [...request.logged].reverse(),
    earlierPlan: [...request.earlierPlan].reverse(),
  },
  proposal: {
    ...proposal,
    edits: [...proposal.edits].reverse(),
    exceptions: [...proposal.exceptions].reverse(),
  },
});

const redate: Change = ({ request, proposal }, seed) => {
  const days = DAYS_LATER[seed % DAYS_LATER.length] ?? 7;
  const later = (date: CalendarDate) =>
    new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10) as CalendarDate;
  const dated = <T extends { readonly date: CalendarDate }>(each: T): T => ({
    ...each,
    date: later(each.date),
  });
  return {
    request: {
      ...request,
      weekStart: later(request.weekStart),
      requestedOn: later(request.requestedOn),
      slots: request.slots.map(dated),
      plan: request.plan.map(dated),
      logged: request.logged.map(dated),
      earlierPlan: request.earlierPlan.map(dated),
    },
    proposal: {
      ...proposal,
      assumptions: proposal.assumptions.map((each) => {
        if (each.kind === "order") return dated(each);
        return withAddedSlot(each, dated);
      }),
    },
  };
};

/** New IDs for every session and slot. They read as something else, and keep equal IDs equal. */
const rename: Change = ({ request, proposal }, seed) => {
  const called = (id: PlannedSessionId) => rawName(id, seed) as PlannedSessionId;
  const placed = (id: SlotId) => rawName(id, seed + 1) as SlotId;
  return {
    request: {
      ...request,
      slots: request.slots.map((slot) => ({ ...slot, id: placed(slot.id) })),
      plan: request.plan.map((each) => ({
        ...each,
        id: called(each.id),
        slotId: placed(each.slotId),
      })),
      earlierPlan: request.earlierPlan.map((each) => ({ ...each, id: called(each.id) })),
      logged: request.logged.map((log) =>
        log.plannedSessionId === undefined
          ? log
          : { ...log, plannedSessionId: called(log.plannedSessionId) },
      ),
    },
    proposal: {
      ...proposal,
      edits: proposal.edits.map((edit) =>
        edit.kind === "drop"
          ? { ...edit, sessionId: called(edit.sessionId) }
          : { ...edit, sessionId: called(edit.sessionId), slotId: placed(edit.slotId) },
      ),
      exceptions: proposal.exceptions.map((each) => ({
        ...each,
        sessionId: called(each.sessionId),
      })),
      assumptions: proposal.assumptions.map((each) => {
        if (each.kind === "give-up" || each.kind === "skip") {
          return { ...each, sessionId: called(each.sessionId) };
        }
        if (each.kind === "remove-slot") return { ...each, slotId: placed(each.slotId) };
        if (each.kind === "add-slot")
          return { ...each, slot: { ...each.slot, id: placed(each.slot.id) } };
        if (each.kind === "order") return each;
        const { session } = each;
        const renamed = { ...session, id: called(session.id), slotId: placed(session.slotId) };
        if (each.slot === undefined) return { ...each, session: renamed };
        return { ...each, session: renamed, slot: { ...each.slot, id: placed(each.slot.id) } };
      }),
    },
  };
};

function rawName(id: string, seed: number): string {
  return `${word(seed).replaceAll(" ", "-")}:${id}`;
}

function judge(request: ReplanRequest, proposal: Proposal, rename?: number): string {
  const { breaks, ...rest } = checkProposal(request, proposal);
  const prefix = rename === undefined ? "" : `${word(rename).replaceAll(" ", "-")}:`;
  return verdictText({
    ...rest,
    breaks: breaks.map(({ rule, sessionIds }) => ({
      rule,
      sessionIds: sessionIds.map((id) => id.slice(prefix.length) as PlannedSessionId),
    })),
  });
}

const CHANGES = { relabel, redescribe, reorder, redate, rename };

test("no rule notices a new label, cost, owner, reason, order, date, or ID", () => {
  const scenarios = SCENARIOS.flatMap(({ request, cases }) =>
    cases.map(({ proposal }): GeneratedWeek => ({ request, proposal })),
  );
  const weeks = Array.from({ length: WEEKS }, (_, index) => generateWeek(1_000_000 + index));
  [...scenarios, ...weeks].forEach((original, seed) => {
    const wanted = judge(original.request, original.proposal);
    for (const [name, change] of Object.entries(CHANGES)) {
      // Two hard days around a year or a leap day stay as far apart as they were.
      const changed = change(original, seed);
      const said = judge(changed.request, changed.proposal, name === "rename" ? seed : undefined);
      if (said !== wanted) expect(said, `${name}, week ${seed}`).toBe(wanted);
    }
  });
});
