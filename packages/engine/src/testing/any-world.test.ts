import { test } from "vitest";
import {
  type Assumption,
  type BlockedTime,
  type Edit,
  type Exception,
  IDEAS,
  TIERS,
  type WeekSession,
} from "../index.ts";
import {
  type At,
  add,
  because,
  block,
  blocked,
  cannotAttend,
  climb,
  done,
  drop,
  first,
  giveUp,
  gym,
  inBlockedTime,
  move,
  open,
  put,
  run,
  session,
  skip,
  substitute,
  week,
} from "../scenarios/build.ts";
import { compare } from "./compare.ts";

// A world so small that everything in it meets everything else: two to four
// days, a few hours, three sessions, and every assumption and edit there is.

const WORLDS = 150_000;

function drawsFrom(seed: number) {
  let state = (Math.imul(seed, 2_654_435_761) ^ 0x5bd1e995) >>> 0;
  const upTo = (below: number) => {
    state = (Math.imul(state ^ (state >>> 13), 1_540_483_477) + 0x6d2b79f5) >>> 0;
    return ((state ^ (state >>> 16)) >>> 0) % below;
  };
  const pick = <T>(list: readonly T[]): T => list[upTo(list.length)] as T;
  return { upTo, pick, chance: (percent: number) => upTo(100) < percent };
}

test("random weeks in a very small world", () => {
  const names = ["one", "two", "three"] as const;
  const hours = ["08:00", "08:30", "09:00", "10:00", "11:00", "12:00", "12:30", "23:30"] as const;
  const times = ["00:00", "00:00", "08:00", "08:30", "09:00", "10:00", "11:01", "13:30"] as const;
  const rating = [{ legs: 7 }, { legs: 7 }, { legs: 7 }];
  const past = names.map((type) => ({ type, sport: run, tier: "key", ratings: rating }) as const);
  for (let seed = 1; seed <= WORLDS; seed += 1) {
    const { upTo, pick, chance } = drawsFrom(seed);
    const days = pick([
      ["fri", "sat", "sun"],
      ["thu", "fri", "sat", "sun"],
      ["sat", "sun"],
    ] as const);
    const today = pick(["fri", "sat"] as const);
    const day = () => pick<(typeof days)[number]>(days);
    const at = (): At => (chance(50) ? `${day()} ${pick(hours)}` : day());
    const span = () => {
      const from = 8 + upTo(5);
      const to = from + 1 + upTo(4);
      return `${day()} ${String(from).padStart(2, "0")}:00-${String(to).padStart(2, "0")}:00`;
    };
    const sports = () => (chance(50) ? [] : [pick([gym, run, climb])]);
    const outside = days.flatMap((each): BlockedTime[] => [
      blocked(`${each} 00:00-08:00`),
      ...(chance(12)
        ? []
        : [blocked(`${each} ${pick(["10:00", "11:00", "13:00", "14:00"])}-24:00`)]),
    ]);
    const plan = names.slice(0, 1 + upTo(3)).map((name): WeekSession => {
      const mark = pick([undefined, undefined, undefined, "fixed", "can't attend"] as const);
      const sport = pick([gym, run, run, climb]);
      const minutes = chance(6) ? pick([600, 900, 1_500]) : pick([30, 60, 60, 90, 120]);
      const planned = session(name, sport, at(), minutes, pick(TIERS), mark);
      return chance(35) ? inBlockedTime(planned) : planned;
    });
    const name = () => (chance(3) ? "nobody" : pick(plan).id);
    const isOver = ({ date }: WeekSession) =>
      date <= (today === "fri" ? "2026-03-06" : "2026-03-07");
    const request = week({
      today,
      at: pick(times),
      blocked: [...outside, ...(chance(30) ? [blocked(span(), ...sports())] : [])],
      plan,
      logged: plan.flatMap((each) =>
        isOver(each) && chance(25) ? [done(each.id, { minutes: pick([30, 60, 120]) })] : [],
      ),
      past: chance(30) ? past : [],
      next: chance(15) ? [session("one-next", run, "next-mon", 60, "key")] : [],
      ...(chance(90) ? { note: "About this week" } : {}),
    });
    const drawAssumption = (): Assumption => {
      const ways: (() => Assumption)[] = [
        () => giveUp(name()),
        () => skip(name()),
        () => cannotAttend(name()),
        () => put(name(), at()),
        () => put(name(), at()),
        () => add("new", pick([gym, run]), at(), pick([30, 60, 120]), { isExtra: chance(30) }),
        () => block(span(), ...sports()),
        () => open(span(), ...sports()),
        () => first(pick(["strength", "endurance"]), day()),
      ];
      return pick(ways)();
    };
    const drawEdit = (each: WeekSession): Edit[] => {
      if (chance(45)) return [];
      if (chance(40)) return [drop(each.id)];
      return [each.fixed && chance(80) ? substitute(each.id, at()) : move(each.id, at())];
    };
    const exceptions = plan.flatMap((each): Exception[] => {
      if (!chance(40)) return [];
      const other = pick(plan).id;
      const isAlone = other === each.id || chance(30);
      return [
        isAlone
          ? because(`${pick(["P1", "P2", "P3"] as const)} ${each.id}`)
          : because(`${pick(["P1", "P2"] as const)} ${each.id} ${other}`),
      ];
    });
    const proposal = {
      idea: pick(["keep-everything", "keep-everything", ...IDEAS] as const),
      assumptions: Array.from({ length: pick([0, 0, 1, 2, 3]) }, drawAssumption),
      edits: plan.flatMap(drawEdit),
      exceptions,
      noteMentions: "nothing",
    } as const;
    compare(request, proposal, () => `world ${seed}`);
  }
});
