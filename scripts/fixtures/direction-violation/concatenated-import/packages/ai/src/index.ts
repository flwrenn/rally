export async function load(): Promise<unknown> {
  return await import("../" + "../ingest/src/index.ts");
}
