import {
  type CalendarDate,
  type DailyTotal,
  isTotalledType,
  dailyTotals as totalsOfSamples,
  type UserId,
} from "@rally/engine";
import { and, asc, between, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { PgAsyncTransaction, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { type Database, run } from "./database.ts";
import { dailyTotalColumns, dailyTotalFromRow, sampleColumns, sampleFromRow } from "./from-row.ts";
import { dailyTotals, healthReads, healthSamples } from "./schema.ts";
import type { DateRange } from "./sessions.ts";

type Transaction = PgAsyncTransaction<PgQueryResultHKT>;

const HOUR = 3_600_000;

function totalsOf(userId: UserId, type: string) {
  return and(eq(dailyTotals.userId, userId), eq(dailyTotals.type, type));
}

// PostgreSQL binds at most 65535 parameters in one statement, and a total
// takes 7, so a rebuild of a long history inserts in batches.
const TOTALS_PER_INSERT = 1000;

async function storeTotals(tx: Transaction, userId: UserId, totals: readonly DailyTotal[]) {
  for (let first = 0; first < totals.length; first += TOTALS_PER_INSERT) {
    const batch = totals.slice(first, first + TOTALS_PER_INSERT);
    await tx.insert(dailyTotals).values(batch.map((total) => ({ ...total, userId })));
  }
}

/**
 * Replaces the stored totals of these days with totals of the stored samples.
 * Call it in the transaction that changed the samples, so the two never differ.
 */
export async function recomputeDailyTotals(
  tx: Transaction,
  userId: UserId,
  type: string,
  days: ReadonlySet<CalendarDate>,
): Promise<void> {
  const [first, ...rest] = [...days].sort();
  if (first === undefined) return;
  const last = rest.at(-1) ?? first;
  // A day is the date in the sample's own offset. Real zones run from -12:00
  // to +14:00, but the record accepts any offset under a day. The bounds on the
  // instant let the index narrow the read.
  const from = new Date(Date.parse(`${first}T00:00:00Z`) - 24 * HOUR);
  const through = new Date(Date.parse(`${last}T00:00:00Z`) + 48 * HOUR);
  const rows = await tx
    .select(sampleColumns)
    .from(healthSamples)
    .where(
      and(
        eq(healthSamples.userId, userId),
        eq(healthSamples.type, type),
        between(healthSamples.startedAt, from, through),
        inArray(sql`left(${healthSamples.start}, 10)`, [...days]),
      ),
    );
  const totals = totalsOfSamples(type, rows.map(sampleFromRow));
  await tx
    .delete(dailyTotals)
    .where(and(totalsOf(userId, type), inArray(dailyTotals.day, [...days])));
  await storeTotals(tx, userId, totals);
}

export async function listDailyTotals(
  db: Database,
  userId: UserId,
  range: DateRange,
): Promise<DailyTotal[]> {
  const rows = await run(db, (driver) =>
    driver
      .select(dailyTotalColumns)
      .from(dailyTotals)
      .where(
        and(
          eq(dailyTotals.userId, userId),
          gte(dailyTotals.day, range.from),
          lte(dailyTotals.day, range.to),
        ),
      )
      // Bytewise, so the order does not depend on the server's collation.
      .orderBy(asc(dailyTotals.day), sql`${dailyTotals.type} collate "C"`),
  );
  return rows.map(dailyTotalFromRow);
}

/**
 * Recomputes every total of the user from the stored samples, for samples
 * stored before totals existed. Returns how many totals it stored.
 */
export async function rebuildDailyTotals(db: Database, userId: UserId): Promise<number> {
  const [sampled, totalled] = await run(db, (driver) =>
    Promise.all([
      driver
        .selectDistinct({ type: healthSamples.type })
        .from(healthSamples)
        .where(eq(healthSamples.userId, userId)),
      driver
        .selectDistinct({ type: dailyTotals.type })
        .from(dailyTotals)
        .where(eq(dailyTotals.userId, userId)),
    ]),
  );
  // A type whose totals outlived its samples is rebuilt too, to no totals.
  const types = [...new Set([...sampled, ...totalled].map(({ type }) => type))].sort();
  let stored = 0;
  for (const type of types) {
    stored += await run(db, (driver) =>
      driver.transaction(async (tx) => {
        // applyHealthSnapshot holds this row until its samples and totals
        // commit, so the samples read next are not half of a read.
        await tx
          .select({ type: healthReads.type })
          .from(healthReads)
          .where(and(eq(healthReads.userId, userId), eq(healthReads.type, type)))
          .for("update");
        // A type the rule no longer totals keeps no rows, and its samples are
        // not read.
        const rows = isTotalledType(type)
          ? await tx
              .select(sampleColumns)
              .from(healthSamples)
              .where(and(eq(healthSamples.userId, userId), eq(healthSamples.type, type)))
          : [];
        const totals = totalsOfSamples(type, rows.map(sampleFromRow));
        await tx.delete(dailyTotals).where(totalsOf(userId, type));
        await storeTotals(tx, userId, totals);
        return totals.length;
      }),
    );
  }
  return stored;
}
