import { type Database, DatabaseError, newLoggedSessionId, saveLoggedSession } from "@rally/db";
import { toLoggedSession } from "@rally/engine";
import { z } from "zod";
import type { CurrentUser } from "../../../../lib/current-user";

const logEntry = z.strictObject({
  date: z.string(),
  sport: z.string(),
  sportName: z.string().optional(),
  sessionType: z.string(),
  minutes: z.number(),
  effort: z.number(),
  ratings: z
    .strictObject({
      breathing: z.number().optional(),
      legs: z.number().optional(),
      upperBody: z.number().optional(),
    })
    .optional(),
  plannedSessionId: z.string().optional(),
});

export async function writeLoggedSession(
  request: Request,
  db: Database,
  currentUser: (request: Request) => Promise<CurrentUser>,
): Promise<Response> {
  const user = await currentUser(request);
  if (user.kind === "signed-out") return Response.json({ error: "signed out" }, { status: 401 });
  const mediaType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") {
    return Response.json({ error: "expected JSON" }, { status: 415 });
  }

  const body: unknown = await request.json().catch(() => null);
  const entry = logEntry.safeParse(body);
  if (!entry.success) return Response.json({ error: "invalid logged session" }, { status: 400 });
  const parsed = toLoggedSession({ ...entry.data, id: newLoggedSessionId(), userId: user.userId });
  if (!parsed.ok) {
    return Response.json(
      { error: "invalid logged session", issues: parsed.issues },
      { status: 400 },
    );
  }

  try {
    const result = await saveLoggedSession(db, parsed.value);
    switch (result.kind) {
      case "saved":
        return Response.json(parsed.value, { status: 201 });
      case "planned-session-not-usable":
        return Response.json({ error: "planned session not found" }, { status: 404 });
      case "planned-session-already-logged":
        return Response.json({ error: "planned session already logged" }, { status: 409 });
    }
  } catch (error) {
    if (!(error instanceof DatabaseError)) throw error;
    console.error("POST /api/sessions/logged:", error.message);
    return Response.json({ error: "database call failed" }, { status: 500 });
  }
}
