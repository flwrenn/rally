import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { applyHealthSnapshot } from "@rally/db";
import type { HealthSnapshot } from "@rally/engine";
import { type BridgeParseResult, type BridgeReceipt, parseBridgeBody } from "@rally/ingest";
import { bridgeSnapshot } from "../../../../lib/bridge-import";
import type { CurrentUser } from "../../../../lib/current-user";
import type { DatabaseResult } from "../../../../lib/database";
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

function parsePost(
  body: string,
  receivedAt: string,
  file: string,
): BridgeParseResult & { snapshot?: HealthSnapshot } {
  const parsed = parseBridgeBody(body);
  // Trial bodies need a matching start to infer the limit. Replay handles those in order.
  if (!parsed.ok || parsed.payload.stage !== "data" || parsed.payload.readAt === undefined) {
    return parsed;
  }
  const snapshot = bridgeSnapshot(parsed.payload, receivedAt, file);
  return snapshot ? { ...parsed, snapshot } : { ok: false, issues: ["invalid snapshot"] };
}

export async function receiveBridgePost(
  request: Request,
  config: BridgeConfig,
  now: Date,
  currentUser: (request: Request) => Promise<CurrentUser>,
  database: () => DatabaseResult,
): Promise<Response> {
  if (!tokenMatches(request.headers.get("authorization"), config.token)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  const user = await currentUser(request);
  if (user.kind === "signed-out") return Response.json({ error: "signed out" }, { status: 401 });

  const body = await request.text();
  const receivedAt = now.toISOString();
  const file = `${receivedAt.replaceAll(":", "-")}-${randomUUID()}.json`;
  const parsed = parsePost(body, receivedAt, file);

  const receipt: BridgeReceipt = {
    receivedAt,
    userAgent: request.headers.get("user-agent"),
    verdict: parsed.ok ? "accepted" : "rejected",
    issues: parsed.ok ? [] : parsed.issues,
    body,
  };
  try {
    // A concurrent replay can see the file only after the entire receipt is on disk.
    const path = join(config.dir, file);
    await mkdir(config.dir, { recursive: true, mode: 0o700 });
    await writeFile(`${path}.tmp`, `${JSON.stringify(receipt, null, 2)}\n`, {
      flag: "wx",
      mode: 0o600,
    });
    await rename(`${path}.tmp`, path);
    if (parsed.snapshot) {
      const result = database();
      if (!result.ok) return Response.json({ error: "database not configured" }, { status: 503 });
      await applyHealthSnapshot(result.db, user.userId, parsed.snapshot);
    }
  } catch {
    return Response.json({ error: "bridge storage unavailable" }, { status: 503 });
  }

  if (!parsed.ok) {
    return Response.json({ error: "unexpected payload", issues: parsed.issues }, { status: 422 });
  }
  const { payload } = parsed;
  return Response.json({
    stage: payload.stage,
    samples: payload.stage === "data" ? payload.samples.length : 0,
  });
}
