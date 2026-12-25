// Compares the replanner rules in docs/RULES.md with the table in the engine:
// each rule's ID, kind, text, grade, and citation, and the words of limit L5
// (boundary 10 in docs/ARCHITECTURE.md). The two are written by hand, and
// a proposal shows the code's copy to the user.
//
// usage: node scripts/check-rule-table.ts [RULES.md]
// exit:  0 the same, 1 they differ, 2 bad invocation.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ENGLISH_EMERGENCY_WORDS,
  ENGLISH_HEALTH_WORDS,
  FRENCH_EMERGENCY_WORDS,
  FRENCH_HEALTH_WORDS,
  RULES,
} from "../packages/engine/src/index.ts";

const path = process.argv[2] ?? join(import.meta.dirname, "../docs/RULES.md");
let text = "";
try {
  text = readFileSync(path, "utf8");
} catch {
  console.error(`Expected a rules document at ${path}.`);
  process.exit(2);
}

function tableUnder(heading: string, kind: string): string[] {
  const section = text.split(/^## /m).find((part) => part.startsWith(`${heading}\n`)) ?? "";
  return section.split("\n").flatMap((line) => {
    const cells = line.split("|").map((cell) => cell.trim());
    const [, id, rule, grade, , citation] = cells;
    return id && /^[LP]\d+$/.test(id) ? [[id, kind, rule, grade, citation].join(" | ")] : [];
  });
}

function wordsOf(language: string): string {
  const line = text.split("\n").find((each) => each.startsWith(`- **${language}:** `)) ?? "";
  return `${language} words: ${line.slice(`- **${language}:** `.length)}`;
}

const documented = [
  ...tableUnder("Limits", "limit"),
  ...tableUnder("Preferences", "preference"),
  wordsOf("English"),
  wordsOf("French"),
  wordsOf("Emergency, English"),
  wordsOf("Emergency, French"),
];
const coded = [
  ...Object.entries(RULES).map(([id, { kind, text: rule, grade, gradeScope, citation }]) =>
    [id, kind, rule, gradeScope ? `${grade}, ${gradeScope}` : grade, citation].join(" | "),
  ),
  `English words: ${ENGLISH_HEALTH_WORDS.join(", ")}`,
  `French words: ${FRENCH_HEALTH_WORDS.join(", ")}`,
  `Emergency, English words: ${ENGLISH_EMERGENCY_WORDS.join(", ")}`,
  `Emergency, French words: ${FRENCH_EMERGENCY_WORDS.join(", ")}`,
];

const onlyIn = (some: string[], others: string[]) => some.filter((row) => !others.includes(row));
const differences = [
  ...onlyIn(documented, coded).map((row) => `only in the document: ${row}`),
  ...onlyIn(coded, documented).map((row) => `only in the engine:   ${row}`),
];
if (differences.length > 0) {
  console.error(differences.join("\n"));
  console.error("\nrule-table: FAILED. Fix docs/RULES.md or the engine, in one pull request.");
  process.exit(1);
}
console.log(`rule-table: the document and the engine agree on ${Object.keys(RULES).length} rules`);
