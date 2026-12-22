import { expect, test } from "vitest";
import {
  checkProposal,
  ENGLISH_EMERGENCY_WORDS,
  ENGLISH_HEALTH_WORDS,
  FRENCH_EMERGENCY_WORDS,
  FRENCH_HEALTH_WORDS,
} from "../index.ts";
import { accepted, propose, week } from "../scenarios/build.ts";
import { bruteForceVerdict } from "./brute-force-checker.ts";

// Every listed word and phrase with one small change, and next to common
// words. The checker holds its own copy of the lists and its own search.

const LISTED = [
  ...ENGLISH_HEALTH_WORDS,
  ...FRENCH_HEALTH_WORDS,
  ...ENGLISH_EMERGENCY_WORDS,
  ...FRENCH_EMERGENCY_WORDS,
];
const empty = week({ today: "wed", plan: [] });
const { proposal } = propose("", accepted());

function compare(note: string): void {
  const request = { ...empty, note };
  const engine = checkProposal(request, proposal).noteMentions;
  const checker = bruteForceVerdict(request, proposal).noteMentions;
  if (engine !== checker) expect(engine, JSON.stringify(note)).toBe(checker);
}

test("one letter more, less, doubled, swapped, accented, or in capitals", () => {
  const letters = [..."abcdefghijklmnopqrstuvwxyz0é' -"];
  for (const word of LISTED) {
    for (let at = 0; at <= word.length; at += 1) {
      const [before, letter = "", after] = [word.slice(0, at), word[at], word.slice(at + 1)];
      const next = after[0] ?? "";
      compare(`${before}${after}`);
      compare(`${before}${letter}${letter}${after}`);
      compare(`${before}${next}${letter}${after.slice(1)}`);
      compare(`${before}${letter.toUpperCase()}${after}`);
      compare(`${before}${letter}\u0301${after}`);
      for (const extra of letters) {
        compare(`${before}${extra}${letter}${after}`);
        compare(`${before}${extra}${after}`);
      }
    }
  }
}, 60_000);

test("one word of a phrase more, less, doubled, swapped, or replaced", () => {
  const phrases = LISTED.filter((each) => each.includes(" ")).map((each) => each.split(" "));
  const words = [...new Set(phrases.flat())];
  for (const phrase of phrases) {
    for (let at = 0; at <= phrase.length; at += 1) {
      const [before, word, after] = [phrase.slice(0, at), phrase[at], phrase.slice(at + 1)];
      const own = word === undefined ? [] : [word];
      const [next, ...rest] = after;
      compare([...before, ...after].join(" "));
      compare([...before, ...own, ...own, ...after].join(" "));
      if (next !== undefined) compare([...before, next, ...own, ...rest].join(" "));
      compare([...phrase, ...before].join(" "));
      compare([...before, ...phrase].join(" "));
      for (const extra of [...words, "x", "very", "très", "2"]) {
        compare([...before, extra, ...own, ...after].join(" "));
        compare([...before, extra, ...after].join(" "));
      }
      for (const mark of [". ", ", ", "\n", "\n\n", "; ", " - ", "... ", "? ", " / ", ") "]) {
        compare(`${before.join(" ")}${mark}${[...own, ...after].join(" ")}`);
      }
    }
  }
}, 60_000);

test("a common word before, after, or around a listed one", () => {
  const common = [
    ...[
      "the",
      "a",
      "an",
      "my",
      "your",
      "his",
      "this",
      "that",
      "some",
      "any",
      "all",
      "each",
      "both",
    ],
    ...[
      "no",
      "not",
      "never",
      "none",
      "nothing",
      "without",
      "less",
      "zero",
      "hardly",
      "barely",
      "un",
    ],
    ...["if", "when", "until", "unless", "while", "because", "since", "after", "before", "during"],
    ...[
      "and",
      "or",
      "but",
      "nor",
      "so",
      "then",
      "than",
      "as",
      "like",
      "of",
      "in",
      "on",
      "at",
      "to",
    ],
    ...["was", "is", "am", "are", "be", "been", "had", "has", "have", "feel", "felt", "got", "get"],
    ...[
      "may",
      "might",
      "could",
      "would",
      "should",
      "will",
      "maybe",
      "perhaps",
      "if",
      "hope",
      "fear",
    ],
    ...[
      "more",
      "most",
      "very",
      "bit",
      "little",
      "slight",
      "bad",
      "good",
      "old",
      "new",
      "free",
      "over",
    ],
    ...["yesterday", "today", "tomorrow", "week", "year", "ago", "last", "next", "still", "again"],
    ...[
      "le",
      "la",
      "les",
      "un",
      "une",
      "des",
      "du",
      "de",
      "mon",
      "ma",
      "mes",
      "ce",
      "cette",
      "aux",
    ],
    ...[
      "pas",
      "plus",
      "jamais",
      "aucun",
      "aucune",
      "sans",
      "ni",
      "ne",
      "non",
      "rien",
      "peu",
      "trop",
    ],
    ...["si", "quand", "mais", "ou", "et", "donc", "car", "comme", "depuis", "avant", "pendant"],
    ...["je", "tu", "il", "suis", "est", "ai", "eu", "fait", "sens", "peut", "encore", "hier"],
    ...[
      "dog",
      "wife",
      "coach",
      "bike",
      "gym",
      "run",
      "climb",
      "legs",
      "knee",
      "back",
      "genou",
      "dos",
    ],
    ...["Dr", "Mr", "PS", "NB", "TODO", "ok", "yes", "oui", "thanks", "merci", "please", "sorry"],
  ];
  for (const listed of ["sick", "Sore", "mal", "a cold", "flu", "chest pain", "malaise", "faint"]) {
    for (const word of common) {
      const capital = `${word[0]?.toUpperCase()}${word.slice(1)}`;
      for (const near of [word, capital, word.toUpperCase()]) {
        compare(`${near} ${listed}`);
        compare(`${listed} ${near}`);
        compare(`Friday, ${near} the ${listed}. Then ${near}.`);
        compare(`${near} ${near} ${listed} ${near}`);
        compare(`${near}-${listed} and ${listed}-${near}`);
      }
    }
  }
}, 60_000);

test("a listed word at any place of a long note", () => {
  const filler = "no gym but hills ".repeat(300);
  for (let place = 0; place <= 4100; place += 1) {
    const listed = LISTED[place % LISTED.length] ?? "sick";
    compare(`${filler.slice(0, place)} ${listed} ok`);
  }
}, 60_000);

test("a listed word inside a longer one, however long that is", () => {
  const letters = "trailrunningtrainingwithfriendsinthehillsonsundaymorningbeforebreakfast";
  for (const listed of LISTED) {
    for (let length = 1; length <= letters.length; length += 1) {
      const long = letters.slice(0, length);
      compare(`#${long}${listed}`);
      compare(`${listed}${long}`);
      compare(`${long}${listed}${long}`);
      compare(`${long} ${listed}`);
    }
  }
}, 60_000);
