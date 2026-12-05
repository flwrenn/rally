export async function probeMessage(label: string, db: any, tables: any): Promise<void> {
  try {
    await db.insert(tables.loggedSessions).values({ userId: "SECRET-USER", date: "2026-01-05", sportKind: "gym", sessionType: "SECRET-TYPE", minutes: 77, effort: 11 });
  } catch (error: any) {
    const text = String(error.message);
    console.log(label, "message carries values:", text.includes("SECRET-TYPE"), "| length", text.length);
    console.log("   ", text.replace(/\s+/g, " ").slice(-170));
  }
}
