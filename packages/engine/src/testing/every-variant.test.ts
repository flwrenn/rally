import { expect, test } from "vitest";
import {
  type Assumption,
  type CalendarDate,
  checkProposal,
  type LoggedSession,
  type Minutes,
  type PlannedSessionId,
  type Proposal,
  type ReplanRequest,
  type SessionSport,
  type Slot,
  TIERS,
  type TimeOfDay,
  toReplanRequest,
} from "../index.ts";
import { climb, gym, named, run } from "../scenarios/build.ts";
import { addedSlots, withAddedSlot } from "./assumptions.ts";
import { compare } from "./compare.ts";
import { NOTE, SITUATIONS } from "./situations.ts";
import { verdictText } from "./verdict-text.ts";

// Every scenario with one part less, one part twice, or other values, and with
// two such changes at once. The checker says what the verdict is then.

type Asked = { request: ReplanRequest; proposal: Proposal };
type Variant = (asked: Asked) => Asked | undefined;

const REQUEST_LISTS = ["slots", "plan", "logged", "earlierPlan"] as const;
const PROPOSAL_LISTS = ["edits", "assumptions", "exceptions"] as const;

/** The first, second, or last few parts of a list are enough, because the lists are short. */
const PLACES = [0, 1, 2, 3, -1] as const;

function lists(change: (list: readonly unknown[], at: number) => unknown[]): Variant[] {
  const inRequest = REQUEST_LISTS.flatMap((key) =>
    PLACES.map(
      (at): Variant =>
        ({ request, proposal }) => {
          if (request[key].at(at) === undefined) return undefined;
          const start = at < 0 ? request[key].length + at : at;
          return { request: { ...request, [key]: change(request[key], start) }, proposal };
        },
    ),
  );
  const inProposal = PROPOSAL_LISTS.flatMap((key) =>
    PLACES.map(
      (at): Variant =>
        ({ request, proposal }) => {
          if (proposal[key].at(at) === undefined) return undefined;
          const start = at < 0 ? proposal[key].length + at : at;
          return { request, proposal: { ...proposal, [key]: change(proposal[key], start) } };
        },
    ),
  );
  return [...inRequest, ...inProposal];
}

const DAY = 86_400_000;

function laterDay(date: CalendarDate, days: number): CalendarDate {
  return new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10) as CalendarDate;
}

/** The whole week some days on, but for its Monday. Not every week leaves room for that. */
const onOtherDays = [-5, -3, -2, -1, 1, 2, 3].map(
  (days): Variant =>
    ({ request, proposal }) => {
      const dated = <T extends { readonly date: CalendarDate }>(each: T): T => ({
        ...each,
        date: laterDay(each.date, days),
      });
      return {
        request: {
          ...request,
          requestedOn: laterDay(request.requestedOn, days),
          slots: request.slots.map(dated),
          plan: request.plan.map(dated),
          logged: request.logged.map(dated),
          earlierPlan: request.earlierPlan.map(dated),
        },
        proposal: {
          ...proposal,
          assumptions: proposal.assumptions.map((each) =>
            each.kind === "order" ? dated(each) : withAddedSlot(each, dated),
          ),
        },
      };
    },
);

const askedOn = [0, 1, 2, 3, 4, 5, 6].map(
  (day): Variant =>
    ({ request, proposal }) => ({
      request: { ...request, requestedOn: laterDay(request.weekStart, day) },
      proposal,
    }),
);

const toMinute = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const toTime = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}` as TimeOfDay;

/** Every slot as early or as late as the day allows, or a little off the hour. */
const atOtherTimes = (["first", "last", 1, -7] as const).map(
  (by): Variant =>
    ({ request, proposal }) => {
      const all = [...request.slots, ...addedSlots(proposal.assumptions)];
      const [first, last] = [
        Math.min(...all.map(({ start }) => toMinute(start))),
        Math.max(...all.map(({ end }) => toMinute(end))),
      ];
      const shift = by === "first" ? -first : by === "last" ? 1439 - last : by;
      if (all.length === 0 || first + shift < 0 || last + shift > 1439) return undefined;
      const shifted = <T extends { readonly start: TimeOfDay; readonly end: TimeOfDay }>(
        each: T,
      ): T => ({
        ...each,
        start: toTime(toMinute(each.start) + shift),
        end: toTime(toMinute(each.end) + shift),
      });
      return {
        request: { ...request, slots: request.slots.map(shifted) },
        proposal: {
          ...proposal,
          assumptions: proposal.assumptions.map((each) => withAddedSlot(each, shifted)),
        },
      };
    },
);

/** One slot or every slot open for the whole day, for half of it, or for a minute. */
const ofOtherHours = [0, 1, 2, -1, "all"].flatMap((at) =>
  [
    ["00:00", "23:59"],
    ["00:00", "12:00"],
    ["12:00", "23:59"],
    ["12:00", "12:01"],
  ].map(
    ([start, end]): Variant =>
      ({ request, proposal }) => {
        const chosen = typeof at === "number" ? request.slots.at(at) : undefined;
        if (at !== "all" && chosen === undefined) return undefined;
        const slots = request.slots.map((each) =>
          at === "all" || each === chosen
            ? { ...each, start: start as TimeOfDay, end: end as TimeOfDay }
            : each,
        );
        return { request: { ...request, slots }, proposal };
      },
  ),
);

const long = (minutes: number) => ({ minutes: minutes as Minutes });

const ofOtherLengths = [1, 20, 45, 61, 120, 400].flatMap((minutes): Variant[] => [
  ({ request, proposal }) => ({
    request: { ...request, plan: request.plan.map((each) => ({ ...each, ...long(minutes) })) },
    proposal,
  }),
  ({ request, proposal }) => ({
    request: { ...request, logged: request.logged.map((each) => ({ ...each, ...long(minutes) })) },
    proposal,
  }),
]);

const ofOtherTiers = [0, 1, 2, "next"] as const;
const tiered = ofOtherTiers.flatMap((tier): Variant[] => {
  const give = <T extends { readonly tier: (typeof TIERS)[number] }>(each: T): T => {
    const place = tier === "next" ? (TIERS.indexOf(each.tier) + 1) % 3 : tier;
    return { ...each, tier: TIERS[place] ?? "key" };
  };
  return [
    ({ request, proposal }) => ({
      request: { ...request, plan: request.plan.map(give) },
      proposal,
    }),
    ({ request, proposal }) => ({
      request: { ...request, earlierPlan: request.earlierPlan.map(give) },
      proposal,
    }),
  ];
});

const OTHER_SPORTS: readonly (readonly [SessionSport, SessionSport])[] = [
  [run, gym],
  [gym, climb],
  [run, named("été")],
  [gym, named("야구")],
  [climb, run],
];

/** Two sports trade places everywhere. */
const ofOtherSports = OTHER_SPORTS.map(
  ([one, other]): Variant =>
    ({ request, proposal }) => {
      const same = (a: SessionSport, b: SessionSport) =>
        a.sport === b.sport && a.sportName === b.sportName;
      const traded = <T extends SessionSport>(each: T): T => {
        const to = same(each, one) ? other : same(each, other) ? one : undefined;
        if (to === undefined) return each;
        const { sportName: _, ...rest } = each;
        return { ...rest, ...to } as unknown as T;
      };
      const slotted = <T extends { readonly sports: readonly SessionSport[] }>(each: T): T => ({
        ...each,
        sports: each.sports.map(traded),
      });
      return {
        request: {
          ...request,
          slots: request.slots.map(slotted),
          plan: request.plan.map(traded),
          logged: request.logged.map(traded),
          earlierPlan: request.earlierPlan.map(traded),
        },
        proposal: {
          ...proposal,
          assumptions: proposal.assumptions.map((each) => {
            if (each.kind === "add-slot") return withAddedSlot(each, slotted);
            if (each.kind === "add-session") {
              return withAddedSlot({ ...each, session: traded(each.session) }, slotted);
            }
            if (each.kind !== "remove-slot" || each.sports === undefined) return each;
            return { ...each, sports: each.sports.map(traded) };
          }),
        },
      };
    },
);

const rated = [-1, 1, "legs", "breathing", "upperBody"] as const;
const ofOtherRatings = rated.map(
  (change): Variant =>
    ({ request, proposal }) => ({
      request: {
        ...request,
        logged: request.logged.map((log) => {
          const entries = Object.entries(log.ratings).flatMap(([area, rating]) => {
            if (rating === undefined || area === change) return [];
            if (typeof change === "string") return [[area, rating]];
            return [[area, Math.min(10, Math.max(0, rating + change))]];
          });
          return { ...log, ratings: Object.fromEntries(entries) as typeof log.ratings };
        }),
      },
      proposal,
    }),
);

const marked = ([undefined, false, true] as const).map(
  (cantAttend): Variant =>
    ({ request, proposal }) => ({
      request: {
        ...request,
        plan: request.plan.map((each) =>
          cantAttend === undefined
            ? { ...each, fixed: false as const, cantAttend: undefined as never }
            : { ...each, fixed: true as const, cantAttend },
        ),
      },
      proposal,
    }),
);

/** IDs that mean nothing to a rule: of logged sessions, and of plans that are gone. */
const ofOtherIds = (["one", "planned", "slot", "gone", "named", "earlier"] as const).map(
  (kind): Variant =>
    ({ request, proposal }) => {
      const added = proposal.assumptions.flatMap((each) =>
        each.kind === "add-session" ? [each.session.id] : [],
      );
      const known = {
        one: "log",
        planned: request.plan[0]?.id,
        slot: request.slots[0]?.id,
        gone: "gone",
        named: added[0],
        earlier: request.earlierPlan[0]?.id,
      }[kind];
      if (known === undefined) return undefined;
      const isTaken = request.logged.some((log) => log.plannedSessionId === known);
      const first = request.logged.findIndex((log) => log.plannedSessionId === undefined);
      const logged = request.logged.map((log, index) => ({
        ...log,
        id: known as string as typeof log.id,
        ...(index === first && !isTaken && kind !== "one"
          ? { plannedSessionId: known as PlannedSessionId }
          : {}),
      }));
      return { request: { ...request, logged }, proposal };
    },
);

/** The lists inside a part, turned round or with each entry twice, which changes nothing. */
const ofOtherLists = [
  <T>(list: readonly T[]): T[] => [...list].reverse(),
  <T>(list: readonly T[]): T[] => [...list, ...list],
].map(
  (change): Variant =>
    ({ request, proposal }) => ({
      request: {
        ...request,
        slots: request.slots.map((each) => ({ ...each, sports: change(each.sports) })),
      },
      proposal: {
        ...proposal,
        assumptions: proposal.assumptions.map((each) => {
          const doubled = (slot: Slot): Slot => ({ ...slot, sports: change(slot.sports) });
          if (each.kind === "add-slot") return withAddedSlot(each, doubled);
          if (each.kind === "add-session") {
            const session = { ...each.session, fromLogs: change(each.session.fromLogs) };
            return withAddedSlot({ ...each, session }, doubled);
          }
          if (each.kind !== "remove-slot" || each.sports === undefined) return each;
          return { ...each, sports: change(each.sports) };
        }),
      },
    }),
);

/** The user skipped one planned session or every one, which counts only on the day of the request. */
const skipping = ([0, 1, 2, -1, "all"] as const).map(
  (at): Variant =>
    ({ request, proposal }) => {
      const chosen = at === "all" ? request.plan : [request.plan.at(at)];
      const skips = chosen.flatMap((each): Assumption[] =>
        each === undefined ? [] : [{ kind: "skip", sessionId: each.id }],
      );
      if (skips.length === 0) return undefined;
      return {
        request,
        proposal: { ...proposal, assumptions: [...skips, ...proposal.assumptions] },
      };
    },
);

/** Each named session brings the slot it stands in, which the week then has twice or only from it. */
const bringing = [true, false].map(
  (isKept): Variant =>
    ({ request, proposal }) => {
      const all = [...request.slots, ...addedSlots(proposal.assumptions)];
      const moved = new Set<string>();
      const assumptions = proposal.assumptions.map((each): Assumption => {
        const slot =
          each.kind === "add-session" && all.find(({ id }) => id === each.session.slotId);
        if (!slot || each.kind !== "add-session" || each.slot || moved.has(slot.id)) return each;
        moved.add(slot.id);
        return { ...each, slot };
      });
      if (moved.size === 0) return undefined;
      const slots = request.slots.filter(({ id }) => isKept || !moved.has(id));
      return { request: { ...request, slots }, proposal: { ...proposal, assumptions } };
    },
);

/** The date of an earlier plan, which no rule reads, and lists in another order. */
const ofOtherOrder: Variant[] = [
  ...[-9_000, -8, -1, 0, 3, 6, 400].map(
    (days): Variant =>
      ({ request, proposal }) => ({
        request: {
          ...request,
          earlierPlan: request.earlierPlan.map((each) => ({
            ...each,
            date: laterDay(request.weekStart, days),
          })),
        },
        proposal,
      }),
  ),
  ({ request, proposal }) => ({
    request,
    proposal: { ...proposal, assumptions: [...proposal.assumptions].reverse() },
  }),
  ({ request, proposal }) => ({
    request: { ...request, slots: [...request.slots].reverse(), plan: [...request.plan].reverse() },
    proposal,
  }),
  ({ request, proposal }) => ({
    request: { ...request, logged: [...request.logged].reverse() },
    proposal: { ...proposal, edits: [...proposal.edits].reverse() },
  }),
];

type Joining = Extract<Proposal["assumptions"][number], { kind: "add-session" }>;

/** The sessions that the note names, with other lengths, and with the logs to supply them or not. */
const ofOtherNamed = [
  ...[1, 20, 45, 120].map((minutes) => ({ minutes, isLogged: false })),
  ...[undefined, 20, 45].map((minutes) => ({ minutes, isLogged: true })),
].flatMap(({ minutes, isLogged }) =>
  ([[], ["minutes"], ["sessionType"], ["sessionType", "minutes"]] as const).map(
    (fromLogs): Variant =>
      ({ request, proposal }) => {
        const change = ({ session }: Joining): Joining["session"] => ({
          ...session,
          fromLogs,
          ...long(minutes ?? session.minutes),
        });
        const named = proposal.assumptions.flatMap((each) =>
          each.kind === "add-session" ? [change(each)] : [],
        );
        const [plan] = [...request.plan, ...request.earlierPlan];
        if (named.length === 0 || plan === undefined) return undefined;
        const logs = named.map((session, index): LoggedSession => {
          const { slotId: _slot, fromLogs: _from, ...own } = session;
          const date = laterDay(request.weekStart, -40);
          const id = `supplied-${index}` as LoggedSession["id"];
          return {
            ...own,
            id,
            date,
            userId: plan.userId,
            effort: 5 as LoggedSession["effort"],
            ratings: {},
          };
        });
        return {
          request: { ...request, logged: isLogged ? [...request.logged, ...logs] : request.logged },
          proposal: {
            ...proposal,
            assumptions: proposal.assumptions.map((each) =>
              each.kind === "add-session" ? { ...each, session: change(each) } : each,
            ),
          },
        };
      },
  ),
);

const smaller: Variant[] = [
  // Only the slots that a planned session or an edit names.
  ({ request, proposal }) => {
    const used = new Set<string>([
      ...request.plan.map(({ slotId }) => slotId),
      ...proposal.edits.flatMap((each) => (each.kind === "drop" ? [] : [each.slotId])),
    ]);
    return {
      request: { ...request, slots: request.slots.filter(({ id }) => used.has(id)) },
      proposal,
    };
  },
  // One slot, which holds every session.
  ({ request, proposal }) => {
    const slot = request.slots.at(-1);
    if (slot === undefined) return undefined;
    return {
      request: {
        ...request,
        slots: [slot],
        plan: request.plan.map((each) => ({ ...each, date: slot.date, slotId: slot.id })),
      },
      proposal,
    };
  },
  ({ request, proposal }) => ({
    request: { ...request, plan: request.plan.slice(0, 1) },
    proposal,
  }),
  ({ request, proposal }) => ({ request: { ...request, logged: [] }, proposal }),
  ({ request, proposal }) => ({ request, proposal: { ...proposal, week: "lighter" } }),
];

const VARIANTS: readonly Variant[] = [
  ...lists((list, at) => list.filter((_, index) => index !== at)),
  ...lists((list, at) => [...list, list[at]]),
  ...onOtherDays,
  ...askedOn,
  ...atOtherTimes,
  ...ofOtherHours,
  ...ofOtherLengths,
  ...tiered,
  ...ofOtherSports,
  ...ofOtherRatings,
  ...marked,
  ...ofOtherIds,
  ...ofOtherNamed,
  ...skipping,
  ...bringing,
  ...ofOtherOrder,
  ...ofOtherLists,
  ...smaller,
];

/** Undefined when the changed week is not one that the engine is asked about. */
function changed(asked: Asked, variant: Variant): Asked | undefined {
  const other = variant(asked);
  if (other === undefined) return undefined;
  const parsed = toReplanRequest(other.request);
  return parsed.ok ? { request: parsed.value, proposal: other.proposal } : undefined;
}

test("every scenario with one or two parts less, twice, or of another value", () => {
  let tried = 0;
  for (const [at, { title, request, proposal }] of SITUATIONS.entries()) {
    const asked = { request: { ...request, note: request.note ?? NOTE }, proposal };
    for (const [index, variant] of VARIANTS.entries()) {
      const once = changed(asked, variant);
      if (once === undefined) continue;
      compare(once.request, once.proposal, () => `${title}, variant ${index}`);
      for (let next = (at + index) % 3; next < VARIANTS.length; next += 3) {
        const second = VARIANTS[next];
        const twice = second && changed(once, second);
        if (twice === undefined) continue;
        tried += 1;
        compare(twice.request, twice.proposal, () => `${title}, variants ${index} and ${next}`);
      }
    }
  }
  expect(tried).toBeGreaterThan(400_000);
});

/** The same data with every absent field present and undefined, as an untyped caller may send it. */
function withUndefined({ request, proposal }: Asked): Asked {
  const logged = request.logged.map((log) => ({
    ...{ plannedSessionId: undefined, sportName: undefined },
    ...{
      ...log,
      ratings: { breathing: undefined, legs: undefined, upperBody: undefined, ...log.ratings },
    },
  }));
  const bare = <T extends object>(each: T): T => ({ sportName: undefined, ...each });
  const loose = {
    request: {
      ...{ note: undefined, continuesPastEmergency: undefined },
      ...request,
      slots: request.slots.map((slot) => ({ ...slot, sports: slot.sports.map(bare) })),
      plan: request.plan.map((each) => ({
        ...bare(each),
        cantAttend: each.fixed && each.cantAttend,
      })),
      earlierPlan: request.earlierPlan.map(bare),
      logged,
    },
    proposal: {
      ...proposal,
      assumptions: proposal.assumptions.map((each) => {
        if (each.kind === "remove-slot") return { sports: undefined, ...each };
        return each.kind === "add-session" ? { ...each, session: bare(each.session) } : each;
      }),
    },
  };
  return loose as unknown as Asked;
}

function copied<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

function freeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const each of Object.values(value)) freeze(each);
  }
  return value;
}

test("a verdict depends on the week and the proposal alone, and changes neither", () => {
  const all = SITUATIONS.map(({ title, request, proposal }) => {
    const asked = freeze(copied({ request, proposal }));
    return { title, asked, wanted: verdictText(checkProposal(asked.request, asked.proposal)) };
  });
  // Again, the other way round, each one twice in a row, and with another object for each part.
  for (const { title, asked, wanted } of [...all].reverse()) {
    for (const each of [asked, asked, copied(asked), withUndefined(asked)]) {
      expect(verdictText(checkProposal(each.request, each.proposal)), title).toBe(wanted);
    }
  }
  // Each week with the proposal of the week before it, and then with its own again.
  for (const [index, { title, asked, wanted }] of all.entries()) {
    const other = all.at(index - 1)?.asked ?? asked;
    compare(asked.request, other.proposal, () => `${title}, with another proposal`);
    expect(verdictText(checkProposal(asked.request, asked.proposal)), title).toBe(wanted);
  }
});
