// THROWAWAY: the same behaviour, asserted against every trial variant.
import { describe, expect, test } from "vitest";
import type { RecordRepository } from "../packages/engine/src/record-draft.ts";

export type Harness = {
  repo: RecordRepository;
  close: () => Promise<void>;
};

const user = "user-a";
const other = "user-b";
const run = { kind: "trail-running" } as const;

export function runContract(name: string, open: () => Promise<Harness>): void {
  describe(name, () => {
    test("a week comes back as record types, scoped to the user", async () => {
      const { repo, close } = await open();
      try {
        const plan = await repo.createEnteredPlan(user);
        expect(plan.origin).toEqual({ kind: "entered" });
        const planned = await repo.addPlannedSession({
          planId: plan.id,
          date: "2026-01-05",
          sport: run,
          sessionType: "easy run",
          tier: "supporting",
          minutes: 45,
        });
        const logged = await repo.logSession({
          userId: user,
          date: "2026-01-05",
          sport: { kind: "bouldering" },
          sessionType: "limit bouldering",
          minutes: 90,
          effort: 7,
          ratings: { breathing: 2, legs: null, upperBody: 6, fingers: 8 },
          plannedSessionId: planned.id,
        });
        await repo.logSession({
          userId: other,
          date: "2026-01-05",
          sport: { kind: "other", name: "yoga" },
          sessionType: "yin",
          minutes: 30,
          effort: 1,
          ratings: { breathing: null, legs: null, upperBody: null, fingers: null },
          plannedSessionId: null,
        });
        const week = await repo.week(user, "2026-01-05", "2026-01-11");
        expect(week.planned).toEqual([planned]);
        expect(week.logged).toEqual([logged]);
        expect(logged.date).toBe("2026-01-05");
        // The record's instants are ISO 8601 in UTC, whatever the driver returns.
        expect(logged.loggedAt).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
        expect(JSON.parse(JSON.stringify(week))).toEqual(week);
      } finally {
        await close();
      }
    });

    test("an unconfirmed extracted plan's sessions stay out of the week", async () => {
      const { repo, close } = await open();
      try {
        const draft = await repo.createExtractedPlan(user);
        await repo.addPlannedSession({
          planId: draft.id,
          date: "2026-01-06",
          sport: { kind: "gym" },
          sessionType: "lower body",
          tier: "key",
          minutes: 60,
        });
        expect((await repo.week(user, "2026-01-05", "2026-01-11")).planned).toEqual([]);
        const plan = await repo.confirmPlan(user, draft.id, "2026-01-06T10:00:00.000Z");
        expect(plan.origin).toEqual({ kind: "extracted", confirmedAt: "2026-01-06T10:00:00.000Z" });
        expect((await repo.week(user, "2026-01-05", "2026-01-11")).planned).toHaveLength(1);
      } finally {
        await close();
      }
    });

    test("the database refuses what the types forbid", async () => {
      const { repo, close } = await open();
      try {
        const base = {
          userId: user,
          date: "2026-01-05",
          sessionType: "easy run",
          minutes: 45,
          plannedSessionId: null,
        };
        const none = { breathing: null, legs: null, upperBody: null, fingers: null };
        await expect(
          repo.logSession({ ...base, sport: run, effort: 11, ratings: none }),
        ).rejects.toThrow();
        await expect(
          repo.logSession({ ...base, sport: run, effort: 5, ratings: { ...none, fingers: 3 } }),
        ).rejects.toThrow();
        await expect(
          repo.logSession({
            ...base,
            sport: run,
            effort: 5,
            ratings: none,
            plannedSessionId: "00000000-0000-4000-8000-000000000000",
          }),
        ).rejects.toThrow();
      } finally {
        await close();
      }
    });
  });
}
