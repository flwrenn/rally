import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { applyHealthSnapshot, type Database } from "@rally/db";
import { type HealthSnapshot, toHealthSnapshot, type UserId } from "@rally/engine";
import { type BridgePayload, parseBridgeBody, parseBridgeReceipt, trialLimit } from "@rally/ingest";

type Data = Extract<BridgePayload, { stage: "data" }>;

export function bridgeSnapshot(
  data: Data,
  receivedAt: string,
  file: string,
  trialTypes?: readonly string[],
): HealthSnapshot | undefined {
  const parsed = toHealthSnapshot({
    type: data.type,
    samples: data.samples,
    readAt: data.readAt ?? receivedAt,
    receivedAt,
    file,
    limit: data.limit ?? (trialTypes && trialLimit(trialTypes, data.type)),
  });
  return parsed.ok ? parsed.value : undefined;
}

async function readAccepted(dir: string, file: string) {
  const receipt = parseBridgeReceipt(await readFile(join(dir, file), "utf8"));
  if (!receipt) throw new Error("invalid bridge receipt");
  if (receipt.verdict === "rejected") return;
  const parsed = parseBridgeBody(receipt.body);
  if (!parsed.ok) throw new Error("invalid accepted bridge body");
  return { receivedAt: receipt.receivedAt, payload: parsed.payload };
}

type Entry = { file: string; receivedAt: string; readAt: number };

// Keep only the ordering keys in memory. A single receipt can hold 1000 samples.
async function receiptOrder(dir: string): Promise<Entry[]> {
  const entries: Entry[] = [];
  for (const file of await readdir(dir)) {
    if (!file.endsWith(".json")) continue;
    const accepted = await readAccepted(dir, file);
    if (!accepted || accepted.payload.stage === "end") continue;
    const { receivedAt, payload } = accepted;
    const readAt = payload.stage === "data" ? payload.readAt : undefined;
    entries.push({ file, receivedAt, readAt: Date.parse(readAt ?? receivedAt) });
  }
  return entries.sort(
    (a, b) =>
      a.readAt - b.readAt ||
      Date.parse(a.receivedAt) - Date.parse(b.receivedAt) ||
      Buffer.compare(Buffer.from(a.file), Buffer.from(b.file)),
  );
}

export async function importBridgeReceipts(db: Database, userId: UserId, dir: string) {
  const counts = { applied: 0, skipped: 0 };
  const starts = new Map<string, readonly string[] | undefined>();
  try {
    for (const { file } of await receiptOrder(dir)) {
      const accepted = await readAccepted(dir, file);
      if (!accepted) throw new Error("receipt changed during import");
      const { payload, receivedAt } = accepted;
      if (payload.stage === "start") {
        // Two starts can share a run stamp. Guessing a limit could erase older samples.
        starts.set(payload.run, starts.has(payload.run) ? undefined : payload.types);
      } else if (payload.stage === "data") {
        const snapshot = bridgeSnapshot(payload, receivedAt, file, starts.get(payload.run));
        if (!snapshot) {
          // Trial receipts predate validation against the record.
          if (payload.readAt !== undefined) throw new Error("invalid bridge snapshot");
          counts.skipped++;
          continue;
        }
        counts[await applyHealthSnapshot(db, userId, snapshot)]++;
      }
    }
    return counts;
  } catch {
    throw new Error("could not import bridge receipts");
  }
}
