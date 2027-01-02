import { test } from "vitest";
import type { Assumption, Edit, WeekSession } from "../index.ts";
import {
  add,
  blocked,
  climb,
  drop,
  gym,
  inBlockedTime,
  move,
  put,
  run,
  session,
  week,
} from "../scenarios/build.ts";
import { compare } from "./compare.ts";
import { drawsFrom } from "./draws.ts";

// One Saturday that is about as full as it can be: up to ten sessions that take
// a few minutes more or less than it has, one that runs into it from Friday
// night, and one that starts early on Sunday.

const DAYS = 60_000;

const clock = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

test("the sessions of one full day, and the nights around it", () => {
  for (let seed = 1; seed <= DAYS; seed += 1) {
    const { upTo, pick, chance } = drawsFrom(seed);
    const from = pick([0, 360, 600, 1_200]);
    const open = pick([60, 90, 120, 240]);
    const sports = pick([[run], [run, gym], [run, gym, climb]] as const);

    const count = pick([2, 3, 5, 9, 10]);
    const short = Array.from({ length: count - 1 }, () => pick([5, 10, 10, 20]));
    const left = open - short.reduce((sum, minutes) => sum + minutes, 0);
    const last = left + pick([-5, 0, 0, 1, 5, 240, 600]);
    const hasDrops = chance(25);
    const assumptions: Assumption[] = [];
    const edits: Edit[] = [];
    const plan = [...short, Math.max(1, last)].map((minutes, index): WeekSession => {
      const name = `s-${index}`;
      const time = clock(Math.min(1_439, from + 10 * upTo(Math.ceil(open / 10) + 1)));
      const at = chance(count > 5 ? 4 : 20) ? (`sat ${time}` as const) : "sat";
      const mark = chance(12) ? "fixed" : undefined;
      const tier = pick(["key", "supporting", "optional"] as const);
      const isMoved = mark === undefined && chance(20);
      const planned = session(name, pick(sports), isMoved ? "thu" : at, minutes, tier, mark);
      if (isMoved) edits.push(move(name, at));
      else if (hasDrops && chance(mark ? 60 : 10)) edits.push(drop(name));
      else if (chance(20)) assumptions.push(put(name, at));
      return chance(12) ? inBlockedTime(planned) : planned;
    });

    const isNightOpen = chance(50);
    if (chance(40)) {
      const minutes = pick([119, 120, 121, 420, 600, 1_500, 2_000, 3_000]);
      const late = session("late", pick(sports), "fri 22:00", minutes, "key", "fixed");
      plan.push(inBlockedTime(late));
    }
    if (chance(40)) {
      const at = pick(["sun 00:00", "sun 00:00", "sun 00:01", "sun 05:00"] as const);
      const early = session("early", pick(sports), at, 30, "key");
      plan.push(isNightOpen ? early : inBlockedTime(early));
    }
    if (chance(20)) {
      const at = chance(50) ? (`sat ${clock(from)}` as const) : "sat";
      assumptions.push(add("new", pick(sports), at, pick([5, 30, open]), { isExtra: true }));
    }

    const end = from + open;
    const request = week({
      today: pick(["fri", "fri", "sat"]),
      at: pick(["00:00", "00:00", "06:10", "20:10"]),
      blocked: [
        ...(from > 0 ? [blocked(`sat 00:00-${clock(from)}`)] : []),
        ...(end < 1_440 && !(isNightOpen && from === 1_200)
          ? [blocked(`sat ${clock(end)}-24:00`)]
          : []),
        // One sport has fewer hours than the others.
        ...(chance(40) ? [blocked(`sat ${clock(from)}-${clock(from + 10)}`, pick(sports))] : []),
        ...(chance(20) ? [blocked(`sat ${clock(from + 30)}-${clock(from + 40)}`)] : []),
        ...(isNightOpen ? [] : [blocked("sun 00:00-06:00")]),
      ],
      plan,
      note: "About Saturday",
    });
    const proposal = {
      idea: "keep-everything",
      assumptions,
      edits,
      exceptions: [],
      noteMentions: "nothing",
    } as const;
    compare(request, proposal, () => `day ${seed}`);
  }
});
