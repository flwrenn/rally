// Compares the replanner rules in docs/RULES.md with the table in the engine:
// each rule's ID, kind, text, grade, basis, and citation, and the words of limit L5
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

/** Every row of a table in the section, in whatever form Markdown allows, but for its head. */
function tableUnder(heading: string, kind: string): string[] {
  const section = text.split(/^## /m).find((part) => part.startsWith(`${heading}\n`)) ?? "";
  const [, , ...rows] = section.split("\n").filter((line) => /(?<!\\)\|/.test(line));
  return rows.map((row) => {
    const cells = row
      .trim()
      .replace(/^\||\|$/g, "")
      .split("|");
    const [id, ...rest] = cells.map((cell) => cell.trim());
    return [id, kind, ...rest].join(" | ");
  });
}

/** Every list item that starts with the label, whatever its bullet, its indent and its emphasis. */
function wordsOf(language: string): string[] {
  return text.split("\n").flatMap((line) => {
    const [, item = ""] = /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/.exec(line) ?? [];
    const [label, ...words] = item.replace(/[*_`]/g, "").split(":");
    return label === language ? [`${language} words: ${words.join(":").trim()}`] : [];
  });
}

const documented = [
  ...tableUnder("Limits", "limit"),
  ...tableUnder("Preferences", "preference"),
  ...["English", "French", "Emergency, English", "Emergency, French"].flatMap(wordsOf),
];
const coded = [
  ...Object.entries(RULES).map(([id, { kind, text: rule, grade, gradeScope, basis, citation }]) =>
    [id, kind, rule, gradeScope ? `${grade}, ${gradeScope}` : grade, basis, citation].join(" | "),
  ),
  `English words: ${ENGLISH_HEALTH_WORDS.join(", ")}`,
  `French words: ${FRENCH_HEALTH_WORDS.join(", ")}`,
  `Emergency, English words: ${ENGLISH_EMERGENCY_WORDS.join(", ")}`,
  `Emergency, French words: ${FRENCH_EMERGENCY_WORDS.join(", ")}`,
];

const count = (rows: string[], row: string) => rows.filter((each) => each === row).length;
const onlyIn = (some: string[], others: string[]) =>
  some.filter((row) => count(some, row) > count(others, row));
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
