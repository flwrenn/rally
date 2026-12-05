import { load } from "@rally/ai";
import type { Limit } from "@rally/db";
import { limit } from "@rally/engine";
import { parsed } from "@rally/ingest";
import { name } from "../name.ts";

export const all = [load, limit, parsed, name] satisfies unknown[];
export type Stored = Limit;
