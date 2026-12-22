import {
  type HealthSample,
  type HealthSnapshot,
  isTotalledType,
  missingHealthSamples,
  sampleDay,
  snapshotCoverage,
  type UserId,
} from "@rally/engine";
import { and, asc, between, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { recomputeDailyTotals } from "./daily-totals.ts";
import { type Database, run } from "./database.ts";
import { sampleColumns, sampleFromRow } from "./from-row.ts";
import { healthReads, healthSamples } from "./schema.ts";

// PostgreSQL binds at most 65535 parameters in one statement, and a sample
// takes 10, so a read of a long history inserts in batches.
const SAMPLES_PER_INSERT = 1000;

function samplesOf(userId: UserId, type: string) {
  return and(eq(healthSamples.userId, userId), eq(healthSamples.type, type));
}

export async function listHealthSamples(
  db: Database,
  userId: UserId,
  type: string,
): Promise<HealthSample[]> {
  const rows = await run(db, (driver) =>
    driver
      .select(sampleColumns)
      .from(healthSamples)
      .where(samplesOf(userId, type))
      .orderBy(desc(healthSamples.startedAt), asc(healthSamples.id)),
  );
  return rows.map(sampleFromRow);
}

export async function applyHealthSnapshot(
  db: Database,
  userId: UserId,
  snapshot: HealthSnapshot,
): Promise<"applied" | "skipped"> {
  const coverage = snapshotCoverage(snapshot);
  if (!coverage) return "skipped";
  const { type, file } = snapshot;
  const times = {
    readAt: new Date(snapshot.readAt),
    receivedAt: new Date(snapshot.receivedAt),
    file,
  };
  const samples = snapshot.samples.map((sample) => ({ ...sample }));
  const scope = samplesOf(userId, type);
  return run(db, (driver) =>
    driver.transaction(async (tx) => {
      // The upsert locks this user's row for this type until the samples commit.
      // An older concurrent writer sees the winning timestamp after it waits.
      const claimed = await tx
        .insert(healthReads)
        .values({ userId, type, ...times })
        .onConflictDoUpdate({
          target: [healthReads.userId, healthReads.type],
          set: times,
          setWhere: sql`(${healthReads.readAt}, ${healthReads.receivedAt}, ${healthReads.file} collate "C")
            < (excluded.read_at, excluded.received_at, excluded.file)`,
        })
        .returning({ type: healthReads.type });
      if (claimed.length === 0) return "skipped";

      const covered =
        coverage.kind === "window"
          ? between(healthSamples.startedAt, new Date(coverage.from), new Date(coverage.through))
          : gt(healthSamples.startedAt, new Date(coverage.after));
      const removed = await tx
        .delete(healthSamples)
        .where(and(scope, covered))
        .returning({ start: healthSamples.start });

      const starts = coverage.retainedStarts.map((start) => new Date(start));
      const retained =
        starts.length === 0
          ? []
          : await tx
              .select(sampleColumns)
              .from(healthSamples)
              .where(and(scope, inArray(healthSamples.startedAt, starts)));
      const additions = missingHealthSamples(samples, retained.map(sampleFromRow));
      for (let first = 0; first < additions.length; first += SAMPLES_PER_INSERT) {
        const batch = additions.slice(first, first + SAMPLES_PER_INSERT);
        await tx.insert(healthSamples).values(
          batch.map((sample) => ({
            ...sample,
            userId,
            type,
            startedAt: new Date(sample.start),
          })),
        );
      }
      // A removed sample that comes back unchanged still names its day, which
      // then recomputes to the same total.
      if (isTotalledType(type)) {
        const days = new Set([...removed, ...additions].map(sampleDay));
        await recomputeDailyTotals(tx, userId, type, days);
      }
      return "applied";
    }),
  );
}
