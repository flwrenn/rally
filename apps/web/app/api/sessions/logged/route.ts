import { currentUser } from "../../../../lib/current-user";
import { database } from "../../../../lib/database";
import { readLoggedSession } from "./read";
import { writeLoggedSession } from "./write";

async function handle(request: Request): Promise<Response> {
  const result = database(process.env);
  if (!result.ok) {
    console.error(`${request.method} /api/sessions/logged:`, result.problems.join("; "));
    return Response.json({ error: "database not configured" }, { status: 503 });
  }
  const answer = request.method === "GET" ? readLoggedSession : writeLoggedSession;
  return answer(request, result.db, currentUser);
}

export { handle as DELETE, handle as GET, handle as PATCH, handle as POST, handle as PUT };
