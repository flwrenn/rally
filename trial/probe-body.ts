// THROWAWAY: prints what a driver returns raw, and what a refused write looks like.
export async function probe(label: string, db: any, tables: any): Promise<void> {
  const { loggedSessions } = tables;
  const [row] = await db
    .insert(loggedSessions)
    .values({ userId: "u", date: "2026-01-05", sportKind: "gym", sessionType: "x", minutes: 1, effort: 1 })
    .returning();
  console.log(label, "raw row:", JSON.stringify({ date: row.date, loggedAt: row.loggedAt, effort: row.effort }), typeof row.effort);
  try {
    await db
      .insert(loggedSessions)
      .values({ userId: "u", date: "2026-01-05", sportKind: "gym", sessionType: "x", minutes: 1, effort: 11 });
  } catch (error: any) {
    const cause = error.cause ?? {};
    console.log(label, "refused write:", JSON.stringify({
      name: error.constructor.name,
      message: String(error.message).slice(0, 90),
      code: error.code,
      causeName: cause.constructor?.name,
      causeCode: cause.code,
      causeConstraint: cause.constraint,
      causeMessage: String(cause.message ?? "").slice(0, 90),
    }));
  }
}
