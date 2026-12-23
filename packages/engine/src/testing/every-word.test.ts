import { expect, test } from "vitest";
import { checkProposal } from "../index.ts";
import { accepted, propose, week } from "../scenarios/build.ts";
import { bruteForceVerdict } from "./brute-force-checker.ts";
import { COMMON, LISTED, NEIGHBORS } from "./words.ts";

// Every listed word and phrase with one small change, and next to common
// words. The checker holds its own copy of the lists and its own search.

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
});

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
      for (const extra of [...words, ...COMMON, "x", "very", "très", "2"]) {
        compare([...before, extra, ...own, ...after].join(" "));
        compare([...before, extra, ...after].join(" "));
      }
      for (const mark of [". ", ", ", "\n", "\n\n", "; ", " - ", "... ", "? ", " / ", ") "]) {
        compare(`${before.join(" ")}${mark}${[...own, ...after].join(" ")}`);
      }
    }
  }
});

test("a common word before, after, or around a listed one", () => {
  for (const listed of ["sick", "Sore", "mal", "a cold", "flu", "chest pain", "malaise", "faint"]) {
    for (const word of COMMON) {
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
});

test("a listed word at any place of a long note", () => {
  const filler = "no gym but hills ".repeat(300);
  for (let place = 0; place <= 4100; place += 1) {
    const listed = LISTED[place % LISTED.length] ?? "sick";
    compare(`${filler.slice(0, place)} ${listed} ok`);
  }
});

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
});

const cased = (word: string): string[] => [
  word,
  `${word[0]?.toUpperCase()}${word.slice(1)}`,
  word.toUpperCase(),
  word.replace(/(^| )./g, (start) => start.toUpperCase()),
  word.replace(/.$/, (end) => end.toUpperCase()),
];

test("every listed word, in any case, before and after every other word", () => {
  const joints = [" ", ", ", ". ", "\n", "-", "'", "/", ": ", " - ", "’", " (", "; ", "... ", "_"];
  let turn = 0;
  for (const listed of LISTED) {
    for (const shown of new Set(cased(listed))) {
      compare(shown);
      for (const mark of [".", "!", "?", ",", ":", ")", "\n", "…", "'", '"']) {
        compare(`${shown}${mark}`);
        compare(`${mark}${shown}`);
        compare(`${shown}${mark} Ok`);
        compare(`Ok${mark} ${shown}`);
      }
      for (const near of [...COMMON, ...NEIGHBORS]) {
        turn += 1;
        const joint = joints[turn % joints.length];
        compare(`${shown} ${near}`);
        compare(`${near} ${shown}`);
        compare(`${shown}${joint}${near}`);
        compare(`${near}${joint}${shown} ${near}`);
      }
    }
  }
});

const SIGNS = [
  "",
  " ",
  ..."()[]{}<>*_~-/\\|'\"`’.,:;!?&+=#@%$^",
  "\n",
  "--",
  "**",
  "~~",
  "()",
  "’’",
  "\u00a0",
];
const PIECES = [
  ...[
    "",
    "s",
    "e",
    "es",
    "ed",
    "ish",
    "ing",
    "er",
    "y",
    "ness",
    "ful",
    "less",
    "like",
    "free",
    "ache",
  ],
  ...[
    "t",
    "ll",
    "m",
    "d",
    "re",
    "ve",
    "un",
    "x",
    "1",
    "2nd",
    "a",
    "A",
    "the",
    "pain",
    "in",
    "br",
    "é",
  ],
];

test("a listed word with any ending, beginning, or cut between any two signs", () => {
  const words = ["sore", "Ill", "mal", "flu", "a cold", "chest pain", "shin splints", "malaise"];
  for (const word of words) {
    for (const before of SIGNS) {
      for (const after of SIGNS) {
        for (const piece of PIECES) {
          compare(`${word}${before}${piece}${after}`);
          compare(`ok ${before}${piece}${after}${word} ok`);
        }
        for (let at = 1; at < word.length; at += 1) {
          compare(`${word.slice(0, at)}${before}${word.slice(at)}${after}`);
          compare(`${before}${word.slice(0, at)}${after}${word.slice(at)}`);
        }
      }
    }
  }
});
