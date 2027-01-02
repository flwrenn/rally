import { expect, test } from "vitest";
import { checkProposal, toReplanRequest } from "../index.ts";
import { accepted, propose, value, week } from "../scenarios/build.ts";
import { bruteForceVerdict } from "./brute-force-checker.ts";
import { AFFIXES, COMMON, LISTED, NEIGHBORS } from "./words.ts";

// Every listed word and phrase with one small change, and next to common
// words. The checker holds its own copy of the lists and its own search.

const empty = week({ today: "wed", plan: [] });
const { proposal } = propose("", accepted());

function compare(note: string): void {
  const request = value(toReplanRequest({ ...empty, note }));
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
    for (const [index, shown] of [...new Set(cased(listed))].entries()) {
      compare(shown);
      for (const mark of [".", "!", "?", ",", ":", ")", "\n", "…", "'", '"']) {
        compare(`${shown}${mark}`);
        compare(`${mark}${shown}`);
        compare(`${shown}${mark} Ok`);
        compare(`Ok${mark} ${shown}`);
      }
      for (const near of [...COMMON, ...NEIGHBORS]) {
        turn += 1;
        // The word itself and its capital meet every neighbor, and the rarer cases a third of them.
        if (index > 1 && turn % 3 !== 0) continue;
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

/** Signs of more than one character, and signs that only look like a letter or a space. */
const JOINERS = [
  ...[
    "⚠️",
    "❤️",
    "👍🏽",
    "👩‍⚕️",
    "🇫🇷",
    "🏴‍☠️",
    "™️",
    "ℹ️",
    "🅰️",
    "#️⃣",
    "1️⃣",
    "\u20e3",
    "\ufe0f",
    "\u200d",
    "\u0301",
  ],
  ...[
    "…",
    "·",
    "•",
    "→",
    "—",
    "–",
    "°",
    "€",
    "£",
    "½",
    "²",
    "¼",
    "№",
    "ª",
    "º",
    "µ",
    "Ω",
    "∞",
    "≠",
  ],
  ...[
    "\u200b",
    "\u2060",
    "\ufeff",
    "\u00ad",
    "\u202f",
    "\u3000",
    "\u180e",
    "\u200e",
    "\u0000",
    "\ufffd",
  ],
  ...SIGNS,
];

test("a phrase with any one or two signs between its words, spaced or not", () => {
  const phrases = LISTED.filter((each) => each.includes(" ")).map((each) => each.split(" "));
  for (const [first = "", ...rest] of phrases) {
    for (const joiner of JOINERS) {
      for (const other of ["", " ", joiner]) {
        compare(`${first} ${joiner}${other}${rest.join(" ")}`);
        compare(`${first}${other}${joiner} ${rest.join(" ")}`);
        compare(`${first} ${joiner}${other} ${rest.join(" ")}`);
        compare(`${[first, ...rest].join(`${other}${joiner}`)}${joiner}`);
      }
      compare(`ok ${joiner}${first}${joiner} ${joiner}${rest.join(joiner)}`);
    }
  }
});

const OPENERS = [
  ...[
    "",
    "",
    "",
    "No gym: ",
    "FYI, ",
    "Sorry, ",
    "Q: ",
    "Re: ",
    "> ",
    "- [ ] ",
    "- [x] ",
    "PS ",
    "If ",
    "When ",
  ],
  ...[
    "Hopefully ",
    "Tomorrow ",
    "Coach says ",
    'He said "',
    "(",
    "Not sure, ",
    "Last year ",
    "In case ",
    "Unless ",
  ],
  ...[
    "Si ",
    "Quand ",
    "Hier ",
    "Demain ",
    "Pas sûr, ",
    "Peut-être ",
    "TODO ",
    "Mon: ",
    "1) ",
    "* ",
    "Title: ",
  ],
];
const SUBJECTS = [
  ...[
    "I",
    "I",
    "my daughter",
    "my wife",
    "my son's",
    "the coach",
    "Dad",
    "nobody",
    "the dog",
    "our team",
  ],
  ...[
    "my partner",
    "a friend",
    "his brother",
    "the kids",
    "everyone",
    "someone at work",
    "she",
    "they",
    "we",
  ],
  ...[
    "mon fils",
    "ma femme",
    "ma fille",
    "le chien",
    "mon mari",
    "un ami",
    "il",
    "elle",
    "on",
    "je",
    "le petit",
  ],
  ...[
    "my knee",
    "the car",
    "the weather",
    "this week",
    "my left leg",
    "mon genou",
    "la météo",
    "it",
    "that",
    "",
  ],
];
const VERBS = [
  ...[
    "is",
    "was",
    "has",
    "had",
    "feels",
    "isn't",
    "is not",
    "might be",
    "will be",
    "could get",
    "gets",
    "got over",
  ],
  ...[
    "recovered from",
    "never had",
    "no longer has",
    "thinks about",
    "is afraid of",
    "reads about",
    "hates",
    "am",
  ],
  ...[
    "est",
    "était",
    "a",
    "avait",
    "n'est pas",
    "n'a plus",
    "aura",
    "craint",
    "a eu",
    "va",
    "ai",
    "se sent",
    "",
  ],
];
const QUALIFIERS = [
  ...[
    "",
    "",
    "no",
    "not",
    "a bit of",
    "some",
    "slight",
    "very",
    "any",
    "more",
    "less",
    "a",
    "the",
    "so",
    "too",
  ],
  ...[
    "un peu",
    "plus de",
    "pas",
    "très",
    "sans",
    "aucune",
    "moins",
    "0",
    "zero",
    "2",
    "fake",
    "almost",
    "un",
    "de la",
  ],
];
const TAILS = [
  ...[
    "",
    "",
    "since Monday",
    "for a week",
    "last year",
    "until Friday",
    "again",
    "now",
    "anymore",
    "if it rains",
  ],
  ...[
    "but fine",
    "after work",
    "as a joke",
    "at the film",
    "on level 3",
    "(old)",
    "free",
    "of running",
    "day off",
  ],
  ...[
    "depuis lundi",
    "l'an dernier",
    "jusqu'à vendredi",
    "encore",
    "ce matin",
    "mais ça va",
    "au travail",
    "5/10",
  ],
];
const CLOSERS = [
  "",
  ".",
  "!",
  "?",
  '"',
  "...",
  " :(",
  " 😀",
  " (joking)",
  " lol",
  ")",
  "\n\nThanks",
  " /s",
  ";",
];

test("a sentence about anyone, however it is said, mentions what it names", () => {
  let turn = 1;
  const pick = (list: readonly string[]) => {
    turn = (Math.imul(turn, 1_664_525) + 1_013_904_223) >>> 0;
    return list[Math.floor((turn / 2 ** 32) * list.length)] ?? "";
  };
  const parts = [SUBJECTS, VERBS, QUALIFIERS, LISTED, TAILS];
  for (let count = 0; count < 400_000; count += 1) {
    const words = parts.map(pick).filter((part) => part !== "");
    // One in four is about nothing that a list has.
    if (count % 4 === 0) words.splice(words.length >> 1, 1, pick(NEIGHBORS));
    compare(`${pick(OPENERS)}${words.join(" ")}${pick(CLOSERS)}`);
  }
});

test("a listed word with any beginning or ending, and any two words that no list has", () => {
  for (const listed of LISTED) {
    for (const affix of AFFIXES) {
      for (const joint of ["", "-", " ", "'"]) {
        compare(`${listed}${joint}${affix}`);
        compare(`${affix}${joint}${listed}`);
        compare(`My ${affix}${joint}${listed}${affix}, today`);
      }
    }
  }
  const words = [...new Set([...COMMON, ...NEIGHBORS])];
  for (const one of words) {
    compare(one);
    for (const other of words) compare(`${one} ${other}`);
  }
});

test("a listed word stretched, spelled out, masked, or run together", () => {
  const signs = [" ", ".", "-", "*", "_", "+", "/", "\u200b", "\u0301"];
  for (const listed of LISTED) {
    const letters = [...listed];
    const words = listed.split(" ");
    const capitals = words.map((word) => `${word[0]?.toUpperCase()}${word.slice(1)}`);
    compare([...letters].reverse().join(""));
    compare(words.join(""));
    compare(capitals.join(""));
    compare(`${words[0]}${capitals.slice(1).join("")}`);
    compare(`#${capitals.join("")} #${words.join("_")} @${words.join(".")}`);
    compare(`${words.map((word) => word[0]).join("")} ${words.join("")}s`);
    for (const sign of signs) {
      compare(letters.join(sign));
      compare(`${letters.join(sign)}, ok`);
      for (let at = 0; at < letters.length; at += 1) {
        const [before, after] = [listed.slice(0, at), listed.slice(at + 1)];
        compare(`${before}${sign}${after}`);
        compare(`${before}${sign}${sign}${after}`);
      }
    }
    for (let at = 0; at < letters.length; at += 1) {
      for (const count of [3, 4, 9]) {
        compare(
          `${listed.slice(0, at)}${(letters[at] ?? "").repeat(count)}${listed.slice(at + 1)}`,
        );
      }
      compare(`${listed.slice(0, at)}${listed.slice(at)}`.slice(0, at + 1));
      compare(listed.slice(at));
    }
    for (const space of [
      "\t",
      "\r\n",
      "\r",
      "\v",
      "\f",
      "\u0085",
      "\u00a0",
      "\u2003",
      "\u2028",
      "\u2029",
    ]) {
      for (const count of [1, 2, 3, 50, 2_000]) compare(words.join(space.repeat(count)));
    }
    for (const count of [2, 3, 10, 500]) compare(`${words.join(" ".repeat(count))} ok`);
  }
});
