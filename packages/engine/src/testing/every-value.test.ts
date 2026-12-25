import { expect, test } from "vitest";
import {
  isCalendarDate,
  isSessionType,
  isSlotId,
  isSportName,
  isTimeOfDay,
  toReplanRequest,
} from "../index.ts";
import { compare } from "./compare.ts";
import { NOTE, SITUATIONS, type Situation } from "./situations.ts";

// Every value of a week in every other place that can hold it, so that two
// things which have nothing to do with each other read the same.

type Value = string | number;
type Asked = Pick<Situation, "request" | "proposal">;

const isText = (value: Value) => typeof value === "string";
const isId = (value: Value) => isSlotId(value);

/** What each place takes, by the name of its field. */
const PLACES: Readonly<Record<string, (value: Value) => boolean>> = {
  ...{ note: isText, why: isText, reason: isText },
  ...{ sessionType: isSessionType, sportName: isSportName },
  ...{ id: isId, slotId: isId, sessionId: isId, plannedSessionId: isId },
  ...{ date: isCalendarDate, start: isTimeOfDay, end: isTimeOfDay },
  minutes: (value) => Number.isInteger(value) && Number(value) > 0,
  ...Object.fromEntries(
    ["effort", "breathing", "legs", "upperBody"].map((key) => [
      key,
      (value: Value) => typeof value === "number" && value >= 0 && value <= 10,
    ]),
  ),
};

/** A copy of the week with other values, and every value that it holds with its field. */
function rewrite(asked: Asked, to: (field: string, value: Value, at: number) => Value) {
  const found: { field: string; value: Value }[] = [];
  const copy = (value: unknown, field: string): unknown => {
    if (typeof value === "string" || typeof value === "number") {
      found.push({ field, value });
      return to(field, value, found.length - 1);
    }
    if (Array.isArray(value)) return value.map((each) => copy(each, field));
    if (typeof value !== "object" || value === null) return value;
    return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, copy(each, key)]));
  };
  return { week: copy(asked, "") as Asked, found };
}

function judge(title: string, { request, proposal }: Asked): boolean {
  const slots = [
    ...request.slots,
    ...proposal.assumptions.flatMap((each) => ("slot" in each && each.slot ? [each.slot] : [])),
  ];
  if (slots.some(({ start, end }) => end <= start)) return false;
  const parsed = toReplanRequest(request);
  if (!parsed.ok) return false;
  compare(parsed.value, proposal, () => title);
  return true;
}

test("any value of a week in any other place that takes it, there alone or wherever it stood", () => {
  let judged = 0;
  for (const [turn, { title, request, proposal }] of SITUATIONS.entries()) {
    const week = { request: { ...request, note: request.note ?? NOTE }, proposal };
    const { found } = rewrite(week, (_, value) => value);
    const values = [...new Set(found.map(({ value }) => value))];
    for (const [at, place] of found.entries()) {
      const takes = PLACES[place.field];
      if (takes === undefined) continue;
      for (const [index, value] of values.entries()) {
        if (value === place.value || !takes(value) || (turn + at + index) % 3 !== 0) continue;
        const said = `${title}: ${value} for ${place.field} ${place.value}`;
        const alone = rewrite(week, (_, old, each) => (each === at ? value : old));
        if (judge(said, alone.week)) judged += 1;
        const everywhere = rewrite(week, (field, old) =>
          old === place.value && PLACES[field]?.(value) ? value : old,
        );
        if (judge(`${said}, everywhere`, everywhere.week)) judged += 1;
      }
    }
  }
  expect(judged).toBeGreaterThan(100_000);
});
