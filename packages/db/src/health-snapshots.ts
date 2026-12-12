import {
  type HealthSample,
  type HealthSnapshot,
  missingHealthSamples,
  snapshotCoverage,
  toHealthSample,
  type UserId,
} from "@rally/engine";
import { and, asc, between, desc, eq, gt, inArray, sql } from "drizzle-orm";
import { type Database, run, unreadableRow } from "./database.ts";
import { healthReads, healthSamples } from "./schema.ts";

const sampleColumns = {
  start: healthSamples.start,
  end: healthSamples.end,
  source: healthSamples.source,
  value: healthSamples.value,
  unit: healthSamples.unit,
  duration: healthSamples.duration,
  name: healthSamples.name,
};

function sampleFromRow(row: HealthSample): HealthSample {
  const parsed = toHealthSample(row);
  if (!parsed.ok) throw unreadableRow("the database holds an invalid Health sample");
  return parsed.value;
}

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
      await tx.delete(healthSamples).where(and(scope, covered));

      const starts = coverage.retainedStarts.map((start) => new Date(start));
      const retained =
        starts.length === 0
          ? []
          : await tx
              .select(sampleColumns)
              .from(healthSamples)
              .where(and(scope, inArray(healthSamples.startedAt, starts)));
      const additions = missingHealthSamples(samples, retained.map(sampleFromRow));
      if (additions.length > 0) {
        await tx.insert(healthSamples).values(
          additions.map((sample) => ({
            ...sample,
            userId,
            type,
            startedAt: new Date(sample.start),
          })),
        );
      }
      return "applied";
    }),
  );
}
