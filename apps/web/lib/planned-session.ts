import { isPlannedSessionId } from "@rally/engine";
import { z } from "zod";

export const planEntry = z.strictObject({
  date: z.string(),
  sport: z.string(),
  sportName: z.string().optional(),
  sessionType: z.string(),
  minutes: z.number(),
  tier: z.string(),
});

/** Rises with each change of a session. A change or a delete names the one it saw. */
export const revision = z.int().min(1);

/** The whole planned session, as it is after the change. */
export const planChange = planEntry.extend({
  id: z.unknown().refine(isPlannedSessionId),
  revision,
});

export const invalidEntry = z.object({ issues: z.array(z.object({ field: z.string() })) });
