import { expect, test } from "vitest";
import { isCalendarDate, isInstant, isMinutes, type Minutes } from "./time.ts";

test("a calendar date is a real day written as YYYY-MM-DD", () => {
  for (const date of ["2026-12-06", "2028-02-29", "2026-01-31", "0001-01-01"]) {
    expect(isCalendarDate(date)).toBe(true);
  }
});

test("a day that does not exist, or another way of writing a date, is rejected", () => {
  const rejected = [
    "2026-02-29",
    "2026-04-31",
    "2026-13-01",
    "2026-00-10",
    "2026-12-6",
    "0000-01-01",
    "2026-12-06T00:00:00.000Z",
    "06/12/2026",
    "",
  ];
  for (const date of rejected) expect(isCalendarDate(date)).toBe(false);
});

test("a point in time is written in UTC to the millisecond, so equal instants are equal text", () => {
  for (const instant of ["2026-12-06T09:30:00.000Z", "2028-02-29T23:59:59.999Z"]) {
    expect(isInstant(instant)).toBe(true);
  }
});

test("a point in time with an offset, without milliseconds, or out of range is rejected", () => {
  const rejected = [
    "2026-12-06T09:30:00Z",
    "2026-12-06T10:30:00.000+01:00",
    "2026-12-06T09:30:00.000",
    "2026-02-30T00:00:00.000Z",
    "2026-12-06T24:00:00.000Z",
    "+012026-12-06T09:30:00.000Z",
    "0000-06-01T09:30:00.000Z",
    "2026-12-06",
    "",
  ];
  for (const instant of rejected) expect(isInstant(instant)).toBe(false);
});

test("a duration is a whole number of minutes, at least one", () => {
  for (const minutes of [1, 45, 2000, 2147483647]) expect(isMinutes(minutes)).toBe(true);
  // 2147483648 is one more than a PostgreSQL integer holds.
  for (const minutes of [0, -30, 45.5, Number.NaN, Number.POSITIVE_INFINITY, 2147483648]) {
    expect(isMinutes(minutes)).toBe(false);
  }
});

test("a value of the wrong primitive type is neither a date, an instant, nor a duration", () => {
  for (const value of [undefined, null, 20261206, new Date(0)]) {
    expect(isCalendarDate(value)).toBe(false);
    expect(isInstant(value)).toBe(false);
  }
  for (const value of [undefined, null, "45"]) expect(isMinutes(value)).toBe(false);
});

test("a plain number is not a duration until it is checked", () => {
  const takesMinutes = (minutes: Minutes) => minutes;
  // @ts-expect-error a number becomes minutes only through isMinutes
  takesMinutes(45);
});
