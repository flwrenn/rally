import { type Database, DatabaseError, listLoggedSessions, listPlannedSessions } from "@rally/db";
import type { UserId } from "@rally/engine";
import type { CurrentUser } from "../../../lib/current-user";
import { parseDateRange } from "../../../lib/date-range";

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
