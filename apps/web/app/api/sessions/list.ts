import {
  type Database,
  DatabaseError,
  type DateRange,
  listLoggedSessions,
  listPlannedSessions,
} from "@rally/db";
import { isCalendarDate, type Parsed, type UserId } from "@rally/engine";
import { z } from "zod";
import type { CurrentUser } from "../../../lib/current-user";

// A parameter that is missing is not a day either, so it gets the same problem.
const day = z.unknown().refine(isCalendarDate, "must be a real day as YYYY-MM-DD");
const querySchema = z.object({ from: day, to: day });

function parseDateRange(query: URLSearchParams): Parsed<DateRange> {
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

export async function listSessions(
  request: Request,
  db: Database,
  currentUser: (request: Request) => Promise<CurrentUser>,
): Promise<Response> {
  const user = await currentUser(request);
  switch (user.kind) {
    case "signed-out":
      return Response.json({ error: "signed out" }, { status: 401 });
    case "signed-in":
      return listSessionsOf(user.userId, request, db);
  }
}

async function listSessionsOf(userId: UserId, request: Request, db: Database): Promise<Response> {
  const range = parseDateRange(new URL(request.url).searchParams);
  if (!range.ok) {
    return Response.json({ error: "invalid date range", issues: range.issues }, { status: 400 });
  }
  try {
    const [planned, logged] = await Promise.all([
      listPlannedSessions(db, userId, range.value),
      listLoggedSessions(db, userId, range.value),
    ]);
    return Response.json({ planned, logged });
  } catch (error) {
    if (!(error instanceof DatabaseError)) throw error;
    // A database error here is a bug or an outage, and the client can act on
    // neither. Its message names a code and a constraint, or a stored session's
    // id and fields, and holds no health value.
    console.error("GET /api/sessions:", error.message);
    return Response.json({ error: "database call failed" }, { status: 500 });
  }
}
