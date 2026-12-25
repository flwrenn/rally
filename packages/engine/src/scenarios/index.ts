import type { Scenario } from "./build.ts";
import { LIMIT_SCENARIOS } from "./limits.ts";
import { NOTE_SCENARIOS } from "./note.ts";
import { PREFERENCE_SCENARIOS } from "./preferences.ts";

export const SCENARIOS: readonly Scenario[] = [
  ...LIMIT_SCENARIOS,
  ...NOTE_SCENARIOS,
  ...PREFERENCE_SCENARIOS,
];
