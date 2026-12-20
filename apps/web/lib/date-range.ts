import type { DateRange } from "@rally/db";
import { isCalendarDate, type Parsed } from "@rally/engine";
import { z } from "zod";

// A parameter that is missing is not a day either, so it gets the same problem.
const day = z.unknown().refine(isCalendarDate, "must be a real day as YYYY-MM-DD");
const querySchema = z.object({ from: day, to: day });

export function parseDateRange(query: URLSearchParams): Parsed<DateRange> {
  const parsed = querySchema.safeParse({ from: query.get("from"), to: query.get("to") });
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((issue) => ({
        field: issue.path.join("."),
        problem: issue.message,
      })),
    };
  }
  const { from, to } = parsed.data;
  // A day is written YYYY-MM-DD, so two days compare as text in calendar order.
  if (from > to) return { ok: false, issues: [{ field: "from", problem: "is after to" }] };
  return { ok: true, value: { from, to } };
}
