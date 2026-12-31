import { type Database, DatabaseError, findLoggedSession } from "@rally/db";
import { isLoggedSessionId } from "@rally/engine";
import type { CurrentUser } from "../../../../lib/current-user";

/** Answers with one log by its id, whatever its day. It says when the log was deleted. */
export async function readLoggedSession(
  request: Request,
  db: Database,
  currentUser: (request: Request) => Promise<CurrentUser>,
): Promise<Response> {
  const user = await currentUser(request);
  if (user.kind === "signed-out") return Response.json({ error: "signed out" }, { status: 401 });
  const id = new URL(request.url).searchParams.get("id");
  if (!isLoggedSessionId(id)) return Response.json({ error: "invalid id" }, { status: 400 });
  try {
    const result = await findLoggedSession(db, user.userId, id);
    switch (result.kind) {
      case "found":
        return Response.json(result.session);
      case "deleted":
        return Response.json({ error: "logged session deleted" }, { status: 410 });
      case "not-found":
        return Response.json({ error: "logged session not found" }, { status: 404 });
    }
  } catch (error) {
    if (!(error instanceof DatabaseError)) throw error;
    console.error("GET /api/sessions/logged:", error.message);
    return Response.json({ error: "database call failed" }, { status: 500 });
  }
}
