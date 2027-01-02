import { expect, test } from "vitest";
import {
  type Assumption,
  checkProposal,
  type Edit,
  type Proposal,
  type SessionSport,
  TIERS,
} from "../index.ts";
import {
  accepted,
  because,
  climb,
  done,
  drop,
  first,
  giveUp,
  gym,
  move,
  type Past,
  propose,
  run,
  session,
  sessionId,
  skip,
  slot,
  substitute,
  unplanned,
  week,
  without,
  withSession,
  withSlot,
} from "../scenarios/build.ts";
import { compare } from "./compare.ts";

// Random weeks in a world so small that everything in it meets everything else:
// seven slots, four sessions, three sports, and a note about nothing but those.

const WEEKS = 50_000;
/** Drawing a week takes most of the time, so each one is asked about more than once. */
const ASKED = 4;

function randomFrom(seed: number) {
  let state = seed;
  const upTo = (count: number) => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return Math.floor((state / 2 ** 32) * count);
  };
  const pick = <T>(list: readonly T[]): T => list[upTo(list.length)] as T;
  return { upTo, pick };
}

const SPORTS = [run, run, gym, gym, climb] as const;
const PLACES = ["mon-a", "thu-a", "fri-a", "fri-b", "fri-c", "sat-a", "sun-a"] as const;
const HOURS = [
  ["06:00", "07:00"],
  ["07:00", "08:00"],
  ["07:30", "09:00"],
  ["10:00", "11:00"],
  ["11:00", "12:00"],
  ["13:00", "14:00"],
  ["13:01", "15:00"],
  ["17:00", "18:00"],
  ["00:00", "23:59"],
  ["00:00", "12:00"],
] as const;
const NAMES = ["one", "two", "three", "four"] as const;
const AREAS = ["legs", "breathing", "upperBody"] as const;

function smallWeek(seed: number) {
  const { upTo, pick } = randomFrom(seed);
  const some = <T>(most: number, make: (index: number) => T): T[] =>
    Array.from({ length: upTo(most + 1) }, (_, index) => make(index));
  const sports = (): SessionSport[] => pick([[run, gym], [run, gym, climb], [run], [gym]]);
  const drawSlot = (name: (typeof PLACES)[number] | "sat-new" | "fri-new" | "tue-new") => {
    const [start, end] = pick(HOURS);
    return slot(name, start, end, ...sports());
  };
  const today = pick(["thu", "fri", "fri", "sat"] as const);
  // A week with few slots is soon full, which P3 asks about.
  const isTight = upTo(2) === 0;
  const chosen = PLACES.filter((name) => name === "mon-a" || upTo(5) > (isTight ? 2 : 0));
  const slots = chosen.map((name) => drawSlot(name));
  const names = NAMES.slice(0, 1 + upTo(Math.min(4, chosen.length)));
  // Nearly every session starts in a slot of its own that fits it.
  const open = [...slots];
  const plan = names.map((name) => {
    const isMissed = isTight && name === "one";
    const at = isMissed ? open[0] : upTo(12) === 0 ? pick(slots) : pick(open);
    const place = at ?? pick(slots);
    if (open.includes(place)) open.splice(open.indexOf(place), 1);
    const mark = pick([undefined, undefined, undefined, undefined, "fixed", "can't attend"]);
    const made = session(
      name,
      upTo(15) === 0 ? pick(SPORTS) : pick(place.sports),
      place.id as "mon-a",
      pick([30, 30, 60, 60, 60, 60, 60, 61]),
      isMissed ? pick(["supporting", "optional", "key"]) : pick(TIERS),
      isMissed ? undefined : (mark as "fixed" | undefined),
    );
    // Two sessions of one type share a history.
    return { ...made, sessionType: session(pick(NAMES), run, "mon-a", 1, "key").sessionType };
  });
  const rating = () => ({ [pick(AREAS)]: pick([0, 6, 7, 7, 8, 10]) });
  const isPast = new Set(
    today === "thu" ? ["mon"] : today === "fri" ? ["mon", "thu"] : ["mon", "thu", "fri"],
  );
  const carried = names.flatMap((name) => {
    if (upTo(5) > 0) return [];
    const on = pick([...isPast, today]) as "mon";
    return [done(name, { on, minutes: pick([30, 60, 90, 200]), ...rating() })];
  });
  if (upTo(3) === 0) {
    carried.push(
      unplanned(pick(NAMES), pick(SPORTS), pick([...isPast, today]) as "mon", 60, rating()),
    );
  }
  const past = NAMES.flatMap((type) => (upTo(4) === 0 ? [type] : [type, type])).map(
    (type): Past => {
      const area = pick(AREAS);
      const tier = pick([...TIERS, undefined]);
      return {
        type: upTo(4) === 0 ? "other" : type,
        sport: pick(SPORTS),
        ...(tier === undefined ? {} : { tier }),
        ratings: Array.from({ length: pick([0, 1, 2, 3, 3, 3, 4]) }, () => {
          return { [area]: pick([6, 7, 7, 8, 9]) };
        }),
      };
    },
  );
  const note = upTo(8) === 0 ? {} : { note: "About this week" };
  const drawn = week({ today, slots, plan, logged: carried, past, ...note });
  // Nothing refuses two logged sessions with one ID, or one that points to a plan that is gone.
  const [isOneId, points] = [upTo(5) === 0, upTo(5) === 0];
  const request = {
    ...drawn,
    logged: drawn.logged.map((log, index) => {
      const id = isOneId ? ("log" as typeof log.id) : log.id;
      if (!points || index % 4 !== 1 || log.plannedSessionId !== undefined) return { ...log, id };
      return { ...log, id, plannedSessionId: sessionId(pick(["extra-0", "extra-1", "gone"])) };
    }),
  };

  const { logged } = request;
  return { request, proposals: Array.from({ length: ASKED }, drawProposal) };

  function drawProposal(): Proposal {
    // Most weeks are asked about with care, so that the later rules get their turn.
    const isWild = upTo(4) === 0;
    const ahead = slots.filter(({ date }) => date >= request.requestedOn);
    const taken = new Set<string>(plan.map(({ slotId }) => slotId));
    const target = (sport?: SessionSport): string => {
      if (isWild && upTo(3) === 0) return pick([...chosen, "sat-new", "fri-new", "nowhere"]);
      const listed = ahead.filter(({ sports: own }) =>
        own.some((one) => one.sport === sport?.sport),
      );
      const free = listed.filter(({ id }) => !taken.has(id));
      const best = free.length > 0 && upTo(8) > 0 ? free : listed.length > 0 ? listed : slots;
      const { id } = pick(best);
      taken.add(id);
      return id;
    };
    const name = () => (isWild && upTo(4) === 0 ? pick(["extra", "nobody"]) : pick(names));
    const assume = some(3, (index): Assumption => {
      switch (upTo(9)) {
        case 0:
          return giveUp(name());
        case 5: {
          const now = plan.filter(({ date }) => date === request.requestedOn);
          return skip(now.length > 0 && upTo(6) > 0 ? pick(now).id : name());
        }
        case 1:
          return without(target());
        case 2:
          return without(target(), pick(SPORTS));
        case 3:
          return withSlot(drawSlot(pick(["sat-new", "fri-new", "tue-new"])));
        case 4: {
          const sport = pick(SPORTS);
          const id = isWild ? pick(["extra", name()]) : `extra-${index}`;
          const from = pick([
            [],
            ["minutes"],
            ["sessionType"],
            ["minutes", "sessionType"],
          ] as const);
          // What the logs supply has to be in them, so most of these copy one that is.
          const own = logged.filter((log) => log.sport === sport.sport);
          const source = own.length > 0 && upTo(8) > 0 ? pick(own) : undefined;
          const minutes = source !== undefined && from.length > 0 ? source.minutes : pick([30, 60]);
          const added = withSession(id, sport, target(sport), minutes, ...from);
          if (added.kind !== "add-session") return added;
          const isTold = source === undefined || from.length === 0;
          const { sessionType } = isTold ? added.session : source;
          const session = { ...added.session, sessionType };
          if (upTo(3) > 0) return { ...added, session };
          const place = drawSlot(pick(["sat-new", "fri-new"]));
          const slot = { ...place, sports: [...place.sports, sport] };
          return { ...added, session: { ...session, slotId: slot.id }, slot };
        }
        default:
          return first(pick(["strength", "endurance"]), pick(["fri", "sat"]));
      }
    });
    const edits = plan.flatMap((each): Edit[] => {
      const isDone = logged.some(({ plannedSessionId }) => plannedSessionId === each.id);
      if ((isDone && !isWild) || upTo(5) < 3) return [];
      if (each.fixed && !isWild) return each.cantAttend ? [substitute(each.id, target(each))] : [];
      if (upTo(3) === 0) return [drop(each.id)];
      return [
        isWild && upTo(6) === 0 ? substitute(each.id, target(each)) : move(each.id, target(each)),
      ];
    });
    if (isWild && upTo(3) === 0) edits.push(drop(name()));
    // The one that is missed takes the slot that another one leaves.
    const [one, other] = plan;
    if (isTight && other?.fixed === false && upTo(3) > 0) {
      const isOwn = (sport: SessionSport | undefined) => other && sport?.sport === other.sport;
      const elsewhere = ahead.filter(
        ({ id, sports: own }) => id !== other?.slotId && own.some(isOwn),
      );
      if (one && other && elsewhere.length > 0) {
        edits.splice(0, 9, move(one.id, other.slotId), move(other.id, pick(elsewhere).id));
      }
    }
    const rule = isTight ? "P3" : pick(["P1", "P2"] as const);
    const reasons = some(4, () =>
      because(
        upTo(3) === 0 ? pick(["P1", "P2", "P3"]) : rule,
        name(),
        pick(["Invented.", "x", " "]),
      ),
    );
    const lighter = upTo(9) === 0;
    return propose("", accepted(), { edits, assume, because: reasons, lighter }).proposal;
  }
}

test("random weeks in a very small world", () => {
  const met = new Map<string, number>();
  for (let seed = 1; seed <= WEEKS; seed += 1) {
    const { request, proposals } = smallWeek(seed);
    for (const [index, proposal] of proposals.entries()) {
      compare(request, proposal, () => `small week ${seed}, proposal ${index}`);
      const { kind, breaks } = checkProposal(request, proposal);
      for (const { rule } of breaks) {
        met.set(`${rule} ${kind}`, (met.get(`${rule} ${kind}`) ?? 0) + 1);
      }
    }
  }
  const wanted = ["L1", "L2", "L3", "L4", "L5", "P1", "P2", "P3"].map((rule) => `${rule} rejected`);
  for (const each of [...wanted, "P1 accepted", "P2 accepted", "P3 accepted"]) {
    expect(met.get(each) ?? 0, each).toBeGreaterThan(9);
  }
});
