import { expect, test, vi } from "vitest";
import { localDay, weekOf } from "./week";

test("reopening this week after Sunday midnight selects and marks Monday", () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date(2026, 11, 13, 23, 59));
    expect(weekOf()).toMatchObject({ date: "2026-12-13", from: "2026-12-07" });
    vi.setSystemTime(new Date(2026, 11, 14, 0, 1));
    expect(weekOf()).toMatchObject({
      date: "2026-12-14",
      today: "2026-12-14",
      from: "2026-12-14",
    });
  } finally {
    vi.useRealTimers();
  }
});

test("the plan starts on the local calendar day even near midnight", () => {
  expect(localDay(new Date(2026, 0, 5, 0, 5))).toBe("2026-01-05");
  expect(localDay(new Date(2026, 0, 4, 23, 55))).toBe("2026-01-04");
});

test("a Sunday belongs to the Monday before it across a year boundary", () => {
  const week = weekOf("2027-01-03");
  expect(week.days).toEqual([
    "2026-12-28",
    "2026-12-29",
    "2026-12-30",
    "2026-12-31",
    "2027-01-01",
    "2027-01-02",
    "2027-01-03",
  ]);
  expect(weekOf(week.previous).to).toBe("2026-12-27");
  expect(weekOf(week.next).from).toBe("2027-01-04");
});

test("a clock change does not shift a planned day", () => {
  expect(weekOf("2026-03-23")).toMatchObject({
    from: "2026-03-23",
    to: "2026-03-29",
    next: "2026-03-30",
  });
});
