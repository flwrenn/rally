import { expect, test } from "vitest";
import { toSlot } from "./slot.ts";

const evening = {
  id: "tue-pm",
  date: "2026-03-03",
  start: "18:00",
  end: "19:30",
  sports: [{ sport: "gym" }, { sport: "other", sportName: " Road  cycling " }],
};

function fieldsOf(input: Partial<typeof evening>): string[] {
  const result = toSlot({ ...evening, ...input });
  return result.ok ? [] : result.issues.map((issue) => issue.field);
}

test("a slot keeps its day, its times, and its sports", () => {
  expect(toSlot(evening)).toStrictEqual({
    ok: true,
    value: {
      ...evening,
      sports: [{ sport: "gym" }, { sport: "other", sportName: "Road cycling" }],
    },
  });
});

test("a slot must end after it starts, on the same day", () => {
  expect(fieldsOf({ end: "18:01" })).toEqual([]);
  expect(fieldsOf({ end: "18:00" })).toEqual(["end"]);
  expect(fieldsOf({ end: "01:00" })).toEqual(["end"]);
});

test("a slot refuses what is not a time, a day, an ID, or a sport", () => {
  for (const time of ["24:00", "9:00", "09:60", "0900", ""]) {
    expect(fieldsOf({ start: time }), time).toContain("start");
  }
  expect(fieldsOf({ end: "25:00" })).toEqual(["end"]);
  expect(fieldsOf({ date: "2026-02-30" })).toEqual(["date"]);
  expect(fieldsOf({ id: "tue pm" })).toEqual(["id"]);
  expect(fieldsOf({ sports: [] })).toEqual(["sports"]);
  expect(fieldsOf({ sports: [{ sport: "padel" }] })).toEqual(["sport"]);
});
