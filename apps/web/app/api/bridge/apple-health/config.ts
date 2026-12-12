import { existsSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { z } from "zod";

export type BridgeConfig = {
  token: string;
  dir: string;
};

// A worktree can be removed, and real health data never goes into git
// (docs/CONVENTIONS.md), so a folder inside any git checkout is refused.
function insideGitCheckout(dir: string): boolean {
  let current = resolve(dir);
  for (;;) {
    if (existsSync(join(current, ".git"))) return true;
    const parent = dirname(current);
    if (parent === current) return false;
    current = parent;
  }
}

export const bridgeDirectory = z
  .string()
  .refine(isAbsolute, "must be an absolute path")
  .refine((dir) => !insideGitCheckout(dir), "must be outside every git checkout");

const bridgeEnvSchema = z.object({
  RALLY_BRIDGE_TOKEN: z.string().min(32, "must be at least 32 characters"),
  RALLY_BRIDGE_DIR: bridgeDirectory,
});

export type BridgeConfigResult =
  | { ok: true; config: BridgeConfig }
  | { ok: false; problems: string[] };

export function parseBridgeConfig(env: Record<string, string | undefined>): BridgeConfigResult {
  const parsed = bridgeEnvSchema.safeParse(env);
  if (!parsed.success) {
    return {
      ok: false,
      problems: parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
    };
  }
  return {
    ok: true,
    config: { token: parsed.data.RALLY_BRIDGE_TOKEN, dir: parsed.data.RALLY_BRIDGE_DIR },
  };
}
