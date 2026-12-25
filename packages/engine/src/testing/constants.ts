import { sampleOf } from "./samples.ts";

// The strings, numbers, and patterns in the engine's own source. A special case
// in the code needs a constant to compare with, so input made from these
// constants tries it as soon as somebody writes one. This only finds input to
// try. The brute-force checker still says what the verdict has to be.

declare global {
  interface ImportMeta {
    /** Vite reads the files when it builds the tests. */
    glob(paths: string[], options: object): Record<string, string>;
  }
}

const SOURCES = import.meta.glob(
  ["../replan/*.ts", "../record/{ids,planned-session,ratings,sport,time}.ts", "!../**/*.test.ts"],
  {
    query: "?raw",
    import: "default",
    eager: true,
  },
);

type Mined = { strings: string[]; numbers: number[]; patterns: string[] };

const ESCAPES: Record<string, string> = { n: "\n", t: "\t", r: "\r", v: "\v", f: "\f", 0: "\0" };

function unescaped(text: string): string {
  return text.replace(
    /\\(u\{([\da-f]+)\}|u([\da-f]{4})|x([\da-f]{2})|[\s\S])/giu,
    (all, one, ...hex) => {
      const code = hex.slice(0, 3).find((each) => typeof each === "string");
      if (code !== undefined) return String.fromCodePoint(Number.parseInt(code, 16));
      return ESCAPES[one] ?? all.slice(1);
    },
  );
}

/** Reads one file from its start to its end, so that a quote in a pattern opens no string. */
function mine(source: string): Mined {
  const [strings, numbers, patterns]: [string[], number[], string[]] = [[], [], []];
  const token = new RegExp(
    [
      String.raw`(?<comment>//[^\n]*|/\*[\s\S]*?\*/)`,
      String.raw`(?<import>\bfrom "[^"]*")`,
      String.raw`(?<text>"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')`,
      "(?<template>`(?:[^`\\\\]|\\\\[sS])*`)",
      String.raw`(?<=(?:[(,=:[!&|?{};+]|return|=>)\s*)/(?<pattern>(?:[^/\\\n[]|\\.|\[(?:[^\]\\\n]|\\.)*\])+)/(?<flags>[a-z]*)`,
      String.raw`(?<number>(?<![\w$.])(?:0x[\da-f_]+|\d[\d_]*(?:\.\d+)?(?:e\d+)?))`,
    ].join("|"),
    "giu",
  );
  for (const { groups = {} } of source.matchAll(token)) {
    if (groups.text !== undefined) strings.push(unescaped(groups.text.slice(1, -1)));
    if (groups.template !== undefined) {
      const parts = groups.template.slice(1, -1).split(/\$\{[^}]*\}/u);
      strings.push(...parts.map(unescaped));
      // A template can hold code, with constants of its own.
      for (const [, code = ""] of groups.template.matchAll(/\$\{([^}]*)\}/gu)) {
        const inner = mine(code);
        strings.push(...inner.strings);
        numbers.push(...inner.numbers);
      }
    }
    if (groups.pattern !== undefined) patterns.push(groups.pattern);
    if (groups.number !== undefined) numbers.push(Number(groups.number.replaceAll("_", "")));
  }
  // A limit is often written as a product, such as 12 * 60.
  for (const [product] of source.matchAll(/\b\d[\d_]*(?:\s*\*\s*\d[\d_]*)+/gu)) {
    const factors = product.split("*").map((each) => Number(each.replaceAll("_", "").trim()));
    numbers.push(factors.reduce((total, each) => total * each, 1));
  }
  return { strings, numbers, patterns };
}

const mined = Object.values(SOURCES).map(mine);

/** Every string of the source that is no longer than a line of a note. */
export const STRINGS: readonly string[] = [
  ...new Set(
    mined.flatMap(({ strings }) =>
      // The L5 lists are single long strings, and `words.ts` has their words.
      strings.flatMap((each) => (each.length > 60 || each.split(", ").length > 4 ? [] : [each])),
    ),
  ),
].filter((each) => each !== "");

export const NUMBERS: readonly number[] = [
  ...new Set(mined.flatMap(({ numbers }) => numbers)),
].sort((a, b) => a - b);

/** The source of every regular expression. */
export const PATTERNS: readonly string[] = [
  ...new Set([
    ...mined.flatMap(({ patterns }) => patterns),
    // A pattern can also be put together from a string.
    ...STRINGS.filter((each) => /[\\[(|^$*+?]/u.test(each)),
  ]),
];

/** Texts that each pattern matches, or nearly does. A wide part of it takes in the given fillers. */
export function matching(count: number, fillers: readonly string[]): string[] {
  const all = PATTERNS.flatMap((pattern, at) =>
    Array.from({ length: count }, (_, turn) => sampleOf(pattern, at * 7_919 + turn, fillers)),
  );
  return [...new Set(all)];
}
