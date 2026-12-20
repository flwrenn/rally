import { type Database, DatabaseError, listDailyTotals } from "@rally/db";
import type { UserId } from "@rally/engine";
import type { CurrentUser } from "../../../lib/current-user";
import { parseDateRange } from "../../../lib/date-range";

export async function listTotals(
  request: Request,
  db: Database,
  currentUser: (request: Request) => Promise<CurrentUser>,
): Promise<Response> {
  const user = await currentUser(request);
  switch (user.kind) {
    case "signed-out":
      return Response.json({ error: "signed out" }, { status: 401 });
    case "signed-in":
      return listTotalsOf(user.userId, request, db);
  }
}

async function listTotalsOf(userId: UserId, request: Request, db: Database): Promise<Response> {
  const range = parseDateRange(new URL(request.url).searchParams);
  if (!range.ok) {
    return Response.json({ error: "invalid date range", issues: range.issues }, { status: 400 });
  }
  try {
    return Response.json({ totals: await listDailyTotals(db, userId, range.value) });
  } catch (error) {
    if (!(error instanceof DatabaseError)) throw error;
    // A database error here is a bug or an outage, and the client can act on
    // neither. Its message names a code and a constraint, or a stored total's
    // refused fields, and holds no health value.
    console.error("GET /api/daily-totals:", error.message);
    return Response.json({ error: "database call failed" }, { status: 500 });
  }
}
