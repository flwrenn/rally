/**
 * Stores what the engine decides. It does not read the bridge:
 * import { parse } from "@rally/ingest";
 */
import type { limit } from "@rally/engine";

export type Limit = typeof limit;
