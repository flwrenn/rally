import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { type BridgeReceipt, parseBridgeBody } from "@rally/ingest";
import type { BridgeConfig } from "./config";

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

function tokenMatches(header: string | null, token: string): boolean {
  const prefix = "Bearer ";
  if (!header?.startsWith(prefix)) return false;
  // Hashing first gives timingSafeEqual the equal lengths it requires.
  return timingSafeEqual(digest(header.slice(prefix.length)), digest(token));
}

export async function receiveBridgePost(
  request: Request,
  config: BridgeConfig,
  now: Date,
): Promise<Response> {
  if (!tokenMatches(request.headers.get("authorization"), config.token)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const body = await request.text();
  const parsed = parseBridgeBody(body);

  // A body the schema rejects is kept too. This milestone exists to find out
  // what the automation sends, and the unexpected payload is the informative one.
  const receipt: BridgeReceipt = {
    receivedAt: now.toISOString(),
    userAgent: request.headers.get("user-agent"),
    verdict: parsed.ok ? "accepted" : "rejected",
    issues: parsed.ok ? [] : parsed.issues,
    body,
  };
  const file = `${receipt.receivedAt.replaceAll(":", "-")}-${randomUUID().slice(0, 8)}.json`;
  await mkdir(config.dir, { recursive: true });
  await writeFile(join(config.dir, file), `${JSON.stringify(receipt, null, 2)}\n`, { flag: "wx" });

  if (!parsed.ok) {
    return Response.json({ error: "unexpected payload", issues: parsed.issues }, { status: 422 });
  }
  const { payload } = parsed;
  return Response.json({
    stage: payload.stage,
    samples: payload.stage === "data" ? payload.samples.length : 0,
  });
}
