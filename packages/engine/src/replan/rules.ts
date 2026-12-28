import { breaksOfL1, breaksOfL2, breaksOfL3, breaksOfL4, breaksOfL5 } from "./limits.ts";
import { breaksOfP1, breaksOfP2, breaksOfP3 } from "./preferences.ts";
import type { Break, RuleId } from "./verdict.ts";
import type { ReplanWeek } from "./week.ts";

/** The order in which the engine judges. A group is judged only when the ones before it hold. */
export const GROUPS = ["note", "edits", "week", "preferences"] as const;

/** One rule of docs/RULES.md: its row in the table there, and its check. */
export type Rule = {
  readonly kind: "limit" | "preference";
  readonly text: string;
  readonly grade: "Trial evidence" | "Expert guideline" | "Convention";
  /** What the grade holds for, when that is less than the rule says. */
  readonly gradeScope?: string;
  readonly citation: string;
  readonly group: (typeof GROUPS)[number];
  readonly breaks: (week: ReplanWeek) => readonly Break[];
};

/** scripts/check-rule-table.ts compares this table with docs/RULES.md. */
export const RULES: Readonly<Record<RuleId, Rule>> = {
  L1: {
    kind: "limit",
    text: "The replanner never adds a session. Every session in the week after is one of the week's planned sessions, or the alternative that L2 allows. The replanner may drop, move, or substitute.",
    grade: "Convention",
    citation: "None",
    group: "edits",
    breaks: breaksOfL1,
  },
  L2: {
    kind: "limit",
    text: 'A fixed session does not move. When the user marks it "can\'t attend", the replanner may propose one alternative: the same session done alone, on another slot.',
    grade: "Convention",
    citation: "None",
    group: "edits",
    breaks: breaksOfL2,
  },
  L3: {
    kind: "limit",
    text: "A session goes only in an available slot that lists its sport and is long enough for it.",
    grade: "Convention",
    citation: "None",
    group: "week",
    breaks: breaksOfL3,
  },
  L4: {
    kind: "limit",
    text: "No optional session is kept while a key session of the same sport that can still take place is dropped.",
    grade: "Convention",
    citation: "None",
    group: "week",
    breaks: breaksOfL4,
  },
  L5: {
    kind: "limit",
    text: "A note that mentions pain, injury, or illness stops all changes. The app suggests rest and points to a professional.",
    grade: "Convention",
    citation: "None",
    group: "note",
    breaks: breaksOfL5,
  },
  P1: {
    kind: "preference",
    text: "Strength and endurance sessions on the same day sit 3 to 6 hours apart. Strength goes first when strength is the priority.",
    grade: "Trial evidence",
    gradeScope: "lower body only",
    citation: "Spacing [42 A], [43 A], [47 A]. Order [45 A], [46 A].",
    group: "preferences",
    breaks: breaksOfP1,
  },
  P2: {
    kind: "preference",
    text: "No two sessions expected to rate high on the same body area fall on consecutive days.",
    grade: "Convention",
    citation: "None for the rule. The ratings follow [23 A], [24 A].",
    group: "preferences",
    breaks: breaksOfP2,
  },
  P3: {
    kind: "preference",
    text: "A missed supporting or optional session is dropped, not moved, when the week is full.",
    grade: "Convention",
    citation: "None for the rule. Related: [50 A].",
    group: "preferences",
    breaks: breaksOfP3,
  },
};
