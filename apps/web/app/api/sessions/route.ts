import { currentUser } from "../../../lib/current-user";
import { database } from "../../../lib/database";
import { listSessions } from "./list";

export async function GET(request: Request): Promise<Response> {
  const result = database(process.env);
  if (!result.ok) {
    // The problems name variables, never their values.
    console.error("The database is not configured:", result.problems.join("; "));
    return Response.json({ error: "database not configured" }, { status: 503 });
  }
  return listSessions(request, result.db, currentUser);
}
