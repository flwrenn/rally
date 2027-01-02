import { expect, test } from "vitest";
import {
  type BlockedTimeInput,
  minuteOfDay,
  type TimeOfDay,
  toBlockedTime,
} from "./blocked-time.ts";

const work = { date: "2026-03-03", start: "09:00", end: "18:00" };

function fieldsOf(input: Partial<BlockedTimeInput>): string[] {
  const result = toBlockedTime({ ...work, ...input });
  return result.ok ? [] : result.issues.map((issue) => issue.field);
}

test("a blocked time keeps its day, its times, and the sports it names", () => {
  expect(toBlockedTime(work)).toStrictEqual({ ok: true, value: work });
  const sports = [{ sport: "gym" }, { sport: "other", sportName: " Road  cycling " }];
  expect(toBlockedTime({ ...work, sports })).toStrictEqual({
    ok: true,
    value: { ...work, sports: [{ sport: "gym" }, { sport: "other", sportName: "Road cycling" }] },
  });
});

test("a blocked time ends after it starts, at midnight at the latest", () => {
  expect(fieldsOf({ end: "09:01" })).toEqual([]);
  expect(fieldsOf({ start: "00:00", end: "24:00" })).toEqual([]);
  for (const end of ["09:00", "08:59", "00:00"]) expect(fieldsOf({ end }), end).toEqual(["end"]);
  expect(fieldsOf({ end: "24:01" })).toEqual(["end"]);
  expect(fieldsOf({ start: "24:00", end: "24:00" })).toEqual(["start"]);
});

test("a blocked time refuses what is not a time, a day, or a sport", () => {
  for (const time of ["9:00", "09:60", "0900", "", "24:00"]) {
    expect(fieldsOf({ start: time }), time).toContain("start");
  }
  expect(fieldsOf({ date: "2026-02-30" })).toEqual(["date"]);
  expect(fieldsOf({ sports: [] })).toEqual(["sports"]);
  expect(fieldsOf({ sports: [{ sport: "padel" }] })).toEqual(["sport"]);
});

test("a time of day is a number of minutes from midnight", () => {
  expect(
    ["00:00", "00:59", "01:00", "12:00", "23:59"].map((each) => minuteOfDay(each as TimeOfDay)),
  ).toEqual([0, 59, 60, 720, 1439]);
  expect(minuteOfDay("24:00")).toBe(1440);
});
