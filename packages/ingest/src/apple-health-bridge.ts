import { z } from "zod";

// What the "rally bridge" shortcut posts (see apple-health-shortcut.ts). One
// run posts a start, then one data body per Health type, then an end.
//
// The trial shortcuts sent neither readAt nor limit. A newer body needs
// both to identify the window it covers.

const run = z.string().min(1);

// The Shortcuts app writes a list of samples as one text with a line per
// sample, so every column of one data body must have the same number of lines.
const column = z.string();

// Observed from the Shortcuts app on iOS 26.1: "2026-01-02T03:04:05+01:00".
const timestamp = z.iso
  .datetime({ offset: true })
  .refine((value) => !value.startsWith("0000") && !/\.\d{4}/.test(value));
const limit = z
  .union([
    z.number(),
    z
      .string()
      .regex(/^[0-9]+$/)
      .transform(Number),
  ])
  .pipe(z.number().int().positive());

const wireSchema = z.discriminatedUnion("stage", [
  z.looseObject({ stage: z.literal("start"), run, types: z.string().default("") }),
  z.looseObject({
    stage: z.literal("data"),
    run,
    type: z.string().min(1),
    readAt: timestamp.optional(),
    limit: limit.optional(),
    value: column,
    unit: column,
    start: column,
    end: column,
    duration: column,
    source: column,
    name: column,
  }),
  z.looseObject({ stage: z.literal("end"), run }),
]);

export type BridgeSample = {
  value: string;
  unit: string;
  start: string;
  end: string;
  duration: string;
  // The app that wrote the sample to Apple Health (D8).
  source: string;
  name: string;
};

type ReadMetadata = { readAt: string; limit: number } | { readAt?: never; limit?: never };

export type BridgePayload =
  | { stage: "start"; run: string; types: string[] }
  | ({ stage: "data"; run: string; type: string; samples: BridgeSample[] } & ReadMetadata)
  | { stage: "end"; run: string };

export type BridgeParseResult =
  | { ok: true; payload: BridgePayload }
  | { ok: false; issues: string[] };

type SamplesResult = { ok: true; samples: BridgeSample[] } | { ok: false; issues: string[] };

function lines(text: string): string[] {
  return text === "" ? [] : text.split("\n");
}

function toSamples(data: BridgeSample): SamplesResult {
  const columns = {
    value: lines(data.value),
    unit: lines(data.unit),
    start: lines(data.start),
    end: lines(data.end),
    duration: lines(data.duration),
    source: lines(data.source),
    name: lines(data.name),
  };
  const count = columns.value.length;
  const uneven = Object.entries(columns)
    .filter(([, column]) => column.length !== count)
    .map(([key]) => key);
  if (uneven.length > 0) {
    return {
      ok: false,
      issues: [`${uneven.join(", ")}: not the same number of lines as value (${count})`],
    };
  }

  const issues: string[] = [];
  const samples = columns.value.map((value, row): BridgeSample => {
    const sample = {
      value,
      unit: columns.unit[row] ?? "",
      start: columns.start[row] ?? "",
      end: columns.end[row] ?? "",
      duration: columns.duration[row] ?? "",
      source: columns.source[row] ?? "",
      name: columns.name[row] ?? "",
    };
    if (sample.source === "") issues.push(`source line ${row + 1}: empty`);
    for (const key of ["start", "end"] as const) {
      if (!timestamp.safeParse(sample[key]).success) {
        issues.push(`${key} line ${row + 1}: not an ISO 8601 date with a time and an offset`);
      }
    }
    return sample;
  });
  return issues.length > 0 ? { ok: false, issues } : { ok: true, samples };
}

export function parseBridgeBody(body: string): BridgeParseResult {
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return { ok: false, issues: ["body: not JSON"] };
  }
  const parsed = wireSchema.safeParse(json);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
    };
  }

  const wire = parsed.data;
  if (wire.stage === "start") {
    return { ok: true, payload: { stage: "start", run: wire.run, types: lines(wire.types) } };
  }
  if (wire.stage === "end") {
    return { ok: true, payload: { stage: "end", run: wire.run } };
  }
  const result = toSamples(wire);
  if (!result.ok) return result;
  const { readAt, limit, run, type } = wire;
  const payload = { stage: wire.stage, run, type, samples: result.samples };
  if (readAt === undefined && limit === undefined) return { ok: true, payload };
  if (readAt === undefined || limit === undefined) {
    return { ok: false, issues: ["readAt and limit must arrive together"] };
  }
  if (result.samples.length > limit) {
    return { ok: false, issues: ["more samples than the read limit"] };
  }
  return { ok: true, payload: { ...payload, readAt, limit } };
}

const receiptSchema = z.object({
  receivedAt: z.iso.datetime({ precision: 3 }).refine((value) => !value.startsWith("0000")),
  userAgent: z.string().nullable(),
  verdict: z.enum(["accepted", "rejected"]),
  issues: z.array(z.string()),
  body: z.string(),
});

export type BridgeReceipt = z.infer<typeof receiptSchema>;

export function parseBridgeReceipt(text: string): BridgeReceipt | undefined {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return undefined;
  }
  return receiptSchema.safeParse(json).data;
}
