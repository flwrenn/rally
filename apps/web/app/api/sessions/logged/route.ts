import { currentUser } from "../../../../lib/current-user";
import { database } from "../../../../lib/database";
import { writeLoggedSession } from "./write";

export async function POST(request: Request): Promise<Response> {
  const result = database(process.env);
  if (!result.ok) {
    console.error("POST /api/sessions/logged:", result.problems.join("; "));
    return Response.json({ error: "database not configured" }, { status: 503 });
  }
  return writeLoggedSession(request, result.db, currentUser);
}
