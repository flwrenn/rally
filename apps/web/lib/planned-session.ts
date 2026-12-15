import { isPlannedSessionId, TIERS } from "@rally/engine";
import { z } from "zod";

export const planEntry = z.strictObject({
  date: z.string(),
  sport: z.string(),
  sportName: z.string().optional(),
  sessionType: z.string(),
  minutes: z.number(),
  tier: z.string(),
});

export const tierChange = z.strictObject({
  id: z.unknown().refine(isPlannedSessionId),
  tier: z.enum(TIERS),
});
export type TierChange = z.infer<typeof tierChange>;

export const invalidEntry = z.object({ issues: z.array(z.object({ field: z.string() })) });
