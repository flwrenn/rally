import {
  type Database,
  DatabaseError,
  newPlannedSessionId,
  savePlannedSession,
  updatePlannedSessionTier,
} from "@rally/db";
import { toPlannedSession } from "@rally/engine";
import type { CurrentUser } from "../../../lib/current-user";
import { planEntry, tierChange } from "../../../lib/planned-session";

export async function writeSession(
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
  try {
    if (request.method === "PATCH") {
      const change = tierChange.safeParse(body);
      if (!change.success) return Response.json({ error: "invalid tier change" }, { status: 400 });
      const { id, tier } = change.data;
      const changed = await updatePlannedSessionTier(db, user.userId, id, tier);
      return changed
        ? new Response(null, { status: 204 })
        : Response.json({ error: "planned session not found" }, { status: 404 });
    }

    const entry = planEntry.safeParse(body);
    if (!entry.success) {
      return Response.json({ error: "invalid planned session" }, { status: 400 });
    }
    const parsed = toPlannedSession({
      ...entry.data,
      id: newPlannedSessionId(),
      userId: user.userId,
      confirmation: { kind: "entered" },
    });
    if (!parsed.ok) {
      return Response.json(
        { error: "invalid planned session", issues: parsed.issues },
        { status: 400 },
      );
    }
    await savePlannedSession(db, parsed.value);
    return Response.json(parsed.value, { status: 201 });
  } catch (error) {
    if (!(error instanceof DatabaseError)) throw error;
    return Response.json({ error: "database call failed" }, { status: 500 });
  }
}
