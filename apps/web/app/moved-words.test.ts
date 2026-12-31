import { expect, test } from "vitest";
import { weekResponse } from "../lib/week-record";
import { movedWords } from "./moved-words";

const run = { sport: "trail-running", sessionType: "Easy run", revision: 1 };
const PLAN = "5b1c7f0e-6a51-4d3c-9d6e-0f2b8a7e4c11";
const plan = { ...run, id: PLAN, date: "2026-12-21", minutes: 40, tier: "key" };
const log = { ...run, ratings: {}, effort: 5 };
const first = { ...log, id: "0d9cdb41-bcf8-4423-846c-32127c86d596", date: plan.date, minutes: 35 };
const redo = {
  ...log,
  id: "a6fbfd17-028b-490e-818a-e15e1295df16",
  date: "2026-12-22",
  minutes: 55,
  plannedSessionId: PLAN,
};
const { plannedSessionId: _, ...unlinked } = redo;

const read = (planned: unknown[], logged: unknown[]) => weekResponse.parse({ planned, logged });
function say(after?: ReturnType<typeof read>) {
  const { planned, logged } = read([plan], [redo, first]);
  const [listed] = planned;
  const [to, from] = logged;
  if (!listed || !to || !from) throw new Error("the test built no sessions");
  return movedWords(listed, to, from, after);
}

const MOVED = "55 min on Tue 22 is on the plan.";
const FIRST = "35 min on Mon 21 is unplanned.";
const PLAN_LEFT = "The planned session is not in this week any more.";

test("a move names the log on the plan and the one it took the place of", () => {
  expect(say()).toBe(`${MOVED} ${FIRST}`);
  expect(say(read([plan], [first, redo]))).toBe(`${MOVED} ${FIRST}`);
});

test("the words follow what another client changed meanwhile", () => {
  const third = { ...redo, id: "c3d9e2a4-1f7b-4e8a-b5c6-7d8e9f0a1b22" };
  const elsewhere = { ...first, plannedSessionId: "9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b10" };
  const longer = { ...redo, minutes: 66, date: "2026-12-23" };
  for (const [week, words] of [
    [
      read([plan], [{ ...first, minutes: 33 }, longer]),
      "66 min on Wed 23 is on the plan. 33 min on Mon 21 is unplanned.",
    ],
    [read([plan], [first, unlinked, third]), "Another log is on the plan now."],
    [read([plan], [first, unlinked]), `55 min on Tue 22 is not on the plan any more. ${FIRST}`],
    [read([plan], [elsewhere, redo]), MOVED],
    [read([plan], [redo]), MOVED],
    [read([plan], [first]), `The log is not in this week any more. ${FIRST}`],
    // The plan was moved to another week, or deleted.
    [read([], [first, redo]), `${MOVED} ${FIRST} ${PLAN_LEFT}`],
    [
      read([], [first, unlinked]),
      `55 min on Tue 22 is not on the plan any more. ${FIRST} ${PLAN_LEFT}`,
    ],
  ] as const) {
    expect(say(week)).toBe(words);
  }
});
