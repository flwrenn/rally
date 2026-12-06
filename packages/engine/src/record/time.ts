/** A day in the user's own calendar, as YYYY-MM-DD. It has no time zone. */
export type CalendarDate = string & { readonly __brand: "CalendarDate" };

/**
 * A point in time in the exact form `Date.prototype.toISOString` writes for
 * years 0001 to 9999. One form per instant makes equal instants equal text and
 * sorts them in time order.
 */
export type Instant = string & { readonly __brand: "Instant" };

/**
 * A duration in whole minutes, at least one and at most what a PostgreSQL
 * integer holds. Load is effort × minutes (D13).
 */
export type Minutes = number & { readonly __brand: "Minutes" };

// PostgreSQL has no year 0000, so a date or a time in it could not be stored.
const year = String.raw`(?!0000)\d{4}`;
const calendarDate = new RegExp(String.raw`^${year}-\d{2}-\d{2}$`);
const instant = new RegExp(String.raw`^${year}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$`);

// Date.parse rolls an impossible day such as 2026-02-30 over into March, so
// only a value that survives the trip back to text names a real day.
function survivesDate(text: string): boolean {
  const time = Date.parse(text);
  return !Number.isNaN(time) && new Date(time).toISOString() === text;
}

export function isCalendarDate(value: unknown): value is CalendarDate {
  return (
    typeof value === "string" && calendarDate.test(value) && survivesDate(`${value}T00:00:00.000Z`)
  );
}

export function isInstant(value: unknown): value is Instant {
  return typeof value === "string" && instant.test(value) && survivesDate(value);
}

export function isMinutes(value: unknown): value is Minutes {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 2147483647;
}
