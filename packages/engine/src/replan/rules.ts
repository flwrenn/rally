import { breaksOfL1, breaksOfL2, breaksOfL3, breaksOfL4, breaksOfL5 } from "./limits.ts";
import { breaksOfP1, breaksOfP2, breaksOfP3 } from "./preferences.ts";
import type { Break, RuleId } from "./verdict.ts";
import type { ReplanWeek } from "./week.ts";

/** The order in which the engine judges. A group is judged only when the ones before it hold. */
export const GROUPS = ["edits", "week", "preferences"] as const;

/** One rule of docs/RULES.md: its row in the table there, and its check. */
export type Rule = {
  readonly kind: "limit" | "preference";
  readonly text: string;
  readonly grade: "Trial evidence" | "Expert guideline" | "Convention";
  /** What the grade holds for, when that is less than the rule says. */
  readonly gradeScope?: string;
  /** Where the design thread took the rule from. */
  readonly basis: string;
  readonly citation: string;
  readonly group: (typeof GROUPS)[number];
  readonly breaks: (week: ReplanWeek) => readonly Break[];
};

/** scripts/check-rule-table.ts compares this table with docs/RULES.md. */
export const RULES: Readonly<Record<RuleId, Rule>> = {
  L1: {
    kind: "limit",
    text: "The replanner never adds a session on its own. Every session in the week after is one of the week's planned sessions, the alternative that L2 allows, or a session that the note asks to add. The replanner may drop, move, or substitute.",
    grade: "Convention",
    basis: "Design choice",
    citation: "None",
    group: "edits",
    breaks: breaksOfL1,
  },
  L2: {
    kind: "limit",
    text: "A fixed session does not move, and it is dropped only when it can't stay. When the user can't attend it, it leaves the week, and the replanner may propose one alternative: the same session done alone, at another time. The proposal labels it as the alternative.",
    grade: "Convention",
    basis: "Design choice",
    citation: "None",
    group: "edits",
    breaks: breaksOfL2,
  },
  L3: {
    kind: "limit",
    text: "A session goes only in hours that are still ahead, that are not blocked for its sport, and that no other session needs. A session that the user planned in blocked hours may stay there.",
    grade: "Convention",
    basis: "Design choice",
    citation: "None",
    group: "week",
    breaks: breaksOfL3,
  },
  L4: {
    kind: "limit",
    text: "No optional session is left to do while a key session of the same sport that can still take place is dropped.",
    grade: "Convention",
    basis: "Coaching convention",
    citation: "None",
    group: "week",
    breaks: breaksOfL4,
  },
  L5: {
    kind: "limit",
    text: "When the note mentions pain, injury, illness, or an emergency sign, the replanner offers a lighter week beside the other proposals, and the app points to a professional. The lighter week starts from the planned week as the note's assumptions describe it, without a session that the note asks to add. It only drops sessions or moves them to a later day, and it holds no alternative from L2. For an emergency sign, the app points to medical help first, and shows the proposals only if the user continues.",
    grade: "Convention",
    basis: "Product boundary",
    citation: "None",
    group: "edits",
    breaks: breaksOfL5,
  },
  P1: {
    kind: "preference",
    text: "Strength and endurance sessions on the same day sit at least 3 hours apart. The session in the higher tier goes first.",
    grade: "Trial evidence",
    gradeScope: "lower body only. Endurance first is a convention.",
    basis: "Trial evidence, lower body only",
    citation: "Spacing [42 A], [43 A], [47 A]. Order [45 A], [46 A].",
    group: "preferences",
    breaks: breaksOfP1,
  },
  P2: {
    kind: "preference",
    text: "No two sessions expected to rate high on the same body area fall on consecutive days.",
    grade: "Convention",
    basis: "Coaching convention, from the user's own history",
    citation: "None for the rule. The ratings follow [23 A], [24 A].",
    group: "preferences",
    breaks: breaksOfP2,
  },
  P3: {
    kind: "preference",
    text: "A missed supporting or optional session is dropped, not moved, when the week is full.",
    grade: "Convention",
    basis: "Coaching convention",
    citation: "None for the rule. Related: [50 A].",
    group: "preferences",
    breaks: breaksOfP3,
  },
};
