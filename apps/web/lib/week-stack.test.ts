import { expect, test } from "vitest";
import { compareWeek, weekResponse } from "./week-record";
import { duration, hourLines, layerWords, tallestDay, totalsOf } from "./week-stack";

const PLAN = "5b1c7f0e-6a51-4d3c-9d6e-0f2b8a7e4c11";
const LOG = "0d9cdb41-bcf8-4423-846c-32127c86d596";
const DAY = "2026-12-22";
const run = { sport: "trail-running", sessionType: "Easy run" };

const plan = (minutes: number, more = {}) => ({
  ...run,
  id: PLAN,
  date: DAY,
  tier: "key",
  revision: 1,
  minutes,
  ...more,
});
const log = (minutes: number, more = {}) => ({
  ...run,
  id: LOG,
  date: DAY,
  effort: 3,
  ratings: {},
  revision: 1,
  minutes,
  ...more,
});

function entriesOf(planned: unknown[], logged: unknown[]) {
  return [...compareWeek(weekResponse.parse({ planned, logged })).values()].flat();
}
function only(planned: unknown[], logged: unknown[]) {
  const [entry, ...others] = entriesOf(planned, logged);
  if (entry === undefined || others.length > 0) throw new Error("expected one entry");
  return entry;
}

test("a pair says how much of the plan was logged", () => {
  const pair = only([plan(40)], [log(35, { plannedSessionId: PLAN })]);
  expect(layerWords(pair, true)).toEqual({ minutes: "35 of 40 min", short: "35/40" });
});

test("a plan without a log says so once its day is past", () => {
  const open = only([plan(30)], []);
  expect(layerWords(open, true)).toEqual({
    minutes: "30 min",
    note: "no log this week",
    short: "30",
  });
  expect(layerWords(open, false)).toEqual({ minutes: "30 min", short: "30" });
});

test("an unplanned log and a log whose plan is elsewhere have different words", () => {
  const elsewhere = { plannedSessionId: "9f8e7d6c-5b4a-4392-8170-6f5e4d3c2b10" };
  expect(layerWords(only([], [log(55)]), true).note).toBe("unplanned");
  expect(layerWords(only([], [log(55, elsewhere)]), true).note).toBe("plan not shown this week");
});

test("totals count unplanned minutes as logged and never as planned", () => {
  const entries = entriesOf([plan(40)], [log(35, { plannedSessionId: PLAN }), log(55)]);
  expect(totalsOf(entries)).toEqual({ planned: 40, logged: 90 });
});

test("a session takes the longer of its plan and its log on the scale", () => {
  const ran = entriesOf([plan(120)], [log(150, { plannedSessionId: PLAN })]);
  const stopped = entriesOf([plan(200)], [log(20, { plannedSessionId: PLAN })]);
  expect(tallestDay([{ entries: ran }])).toBe(150);
  expect(tallestDay([{ entries: stopped }, { entries: ran }])).toBe(200);
});

test("unsaved minutes count on the scale", () => {
  expect(tallestDay([{ entries: entriesOf([plan(120)], []), extra: 30 }])).toBe(150);
});

test("a light week keeps the scale of a two-hour day", () => {
  expect(tallestDay([])).toBe(120);
  expect(tallestDay([{ entries: entriesOf([plan(20)], []) }])).toBe(120);
});

test.each([
  [120, [1, 2]],
  [150, [1, 2]],
  [299, [1, 2, 3, 4]],
  [300, [2, 4]],
  [2_147_483_647, [8_388_608, 16_777_216, 25_165_824, 33_554_432]],
])("%i minutes get hour lines at %j", (tallest, hours) => {
  expect(hourLines(tallest)).toEqual(hours);
});

test.each([
  [0, "0 min"],
  [55, "55 min"],
  [60, "1 h"],
  [152, "2 h 32 min"],
  [600, "10 h"],
])("%i minutes read %s", (minutes, text) => {
  expect(duration(minutes)).toBe(text);
});
