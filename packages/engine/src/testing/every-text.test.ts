import { test } from "vitest";
import {
  checkProposal,
  isPlannedSessionId,
  isSessionType,
  isSportName,
  type PlannedSessionId,
  RULES,
} from "../index.ts";
import {
  accepted,
  add,
  because,
  blocked,
  climb,
  drop,
  giveUp,
  gym,
  named,
  propose,
  run,
  session,
  sessionId,
  week,
} from "../scenarios/build.ts";
import { compare } from "./compare.ts";
import { comparePair, legs } from "./compare-text.ts";
import { SITUATIONS } from "./situations.ts";
import { COMMON, LABEL_WORDS, LISTED, NEIGHBORS, SAME_MEANING } from "./words.ts";

// Text that looks like other text, in every place where the engine compares
// text. The checker folds and splits text on its own.

const JOINTS = ["", " ", "-", "_", ".", ",", "'", "’", "/", "+", "&", " and ", " & ", " - "];
const LETTERS = [
  ...["œ/oe", "æ/ae", "ß/ss", "ø/o", "ł/l", "đ/d", "ı/i", "þ/th", "ĳ/ij", "ŋ/n", "ſ/s", "ﬁ/fi"],
  ...["а/a", "е/e", "о/o", "с/c", "ο/o", "0/o", "1/l", "5/s", "ph/f", "k/c", "y/i", "z/s", "w/v"],
  ...["two/2", "one/1", "’/'", '“/"', "–/-", "…/...", "×/x", "½/1/2", "²/2", "º/o", "™/tm"],
].map((pair) => [pair.slice(0, pair.indexOf("/")), pair.slice(pair.indexOf("/") + 1)] as const);
const AFFIXES = [
  ...["s", "es", "e", "ing", "er", "ed", "x", "1", "2", "01", "!", "?", ".", "*", "#", "@", "-"],
  ...["_", "~", "'", '"', "(", ")", "🙂", "\u200b", "\u200d", "\ufe0f", "\u0301", "\u00ad", "$"],
  ...[
    " 2",
    " (2)",
    " ii",
    " new",
    " easy",
    " hard",
    " run",
    " gym",
    " the",
    " a",
    " 🙂",
    " -",
    " s",
  ],
];

/** Every text that a cleverer comparison might take for this one, and the text itself. */
function likenesses(text: string): string[] {
  const words = text.split(/[^\p{L}\p{N}\p{M}]+/u);
  const forms = ["NFC", "NFD", "NFKC", "NFKD"].map((form) => text.normalize(form));
  const shapes = [text, ...forms].flatMap((each) => [
    ...[each, each.toUpperCase(), each.toLowerCase(), each.toLocaleUpperCase("tr")],
    ...[each.toLocaleLowerCase("tr"), each.replace(/\p{M}/gu, ""), each.replace(/^./u, "X")],
    `${each[0]?.toUpperCase()}${each.slice(1).toLowerCase()}`,
  ]);
  const without = [/\s/gu, /[\p{P}\p{S}]/gu, /\p{N}/gu, /[^\x20-\x7e]/gu, /[aeiouy]/giu, /\W/gu];
  const parts = Array.from({ length: text.length }, (_, at) => [
    text.slice(0, at),
    text.slice(at),
    `${text.slice(0, at)}${text.slice(at + 1)}`,
    `${text.slice(0, at)}${text[at]}${text.slice(at)}`,
    `${text.slice(0, at)}${text[at + 1] ?? ""}${text[at]}${text.slice(at + 2)}`,
  ]).flat();
  return [
    ...shapes,
    ...without.map((part) => text.replace(part, "")),
    text.replace(/(.)\1/gu, "$1"),
    ...JOINTS.map((joint) => words.join(joint)),
    ...words,
    [...words].reverse().join(" "),
    words.map((word) => word[0] ?? "").join(""),
    ...LETTERS.flatMap(([one, other]) => [
      text.replaceAll(one, other),
      text.replaceAll(other, one),
    ]),
    ...AFFIXES.flatMap((affix) => [
      `${text}${affix}`,
      `${affix.trim()}${text}`,
      `${affix} ${text}`,
    ]),
    ...["the", "my", "a", "le", "la", "l'", "mon"].map((article) => `${article} ${text}`),
    ...parts,
  ];
}

const LABELS = [
  ...[
    "water polo",
    "ju-jitsu",
    "cœur",
    "Straße",
    "야구",
    "5 x 5",
    "l'effort",
    "row",
    "Séance dure",
  ],
  ...[
    "easy run",
    "hill repeats",
    "ﬂow",
    "İstanbul",
    "vo₂ max",
    "zone 1",
    "søvn",
    "бокс",
    "ποδόσφαιρο",
  ],
  ...[
    "r.o.w",
    "C++",
    "a|b",
    "$&",
    "天气",
    "क्रिकेट",
    "Muay Thaï",
    "e-bike",
    "test (long)",
    "constructor",
  ],
];

test("a label with one word more is another label", () => {
  for (const label of ["row", "long", "hill repeats", "Séance dure", "야구", "boxe"]) {
    for (const word of new Set([...COMMON, ...NEIGHBORS, ...LABEL_WORDS])) {
      comparePair(label, `${label} ${word}`);
      comparePair(`${word} ${label}`, label);
      comparePair(`${label} ${word}`, `${word} ${label}`);
      comparePair(`${label}-${word}`, `${label}${word}`);
    }
  }
});

test("two names that mean the same to a person are two labels", () => {
  for (const names of SAME_MEANING) {
    for (const [at, one] of names.entries()) {
      for (const other of names.slice(at + 1)) comparePair(one, other);
    }
  }
});

test("a label or an ID next to every text that looks like it", () => {
  for (const label of LABELS) {
    for (const mine of [label, label.replaceAll(" ", "-")]) {
      for (const other of new Set(likenesses(mine))) comparePair(mine, other);
    }
  }
});

/** Every character, with what its cases and its compatible forms turn it into. */
function* characters(): Generator<{ letter: string; forms: string[] }> {
  for (let code = 0x21; code < 0x32000; code += 1) {
    const letter = String.fromCodePoint(code);
    if (/[\p{C}\p{Co}]/u.test(letter)) continue;
    const once = [letter.toUpperCase(), letter.toLowerCase()];
    const all = [letter, ...once].flatMap((each) =>
      [each, ...["NFKC", "NFKD"].map((form) => each.normalize(form))].flatMap((one) => [
        ...[one, one.toUpperCase(), one.toLowerCase(), one.toUpperCase().toLowerCase()],
        one.toLowerCase().replace(/\p{M}/gu, ""),
      ]),
    );
    yield { letter, forms: [...new Set(all)].filter((form) => form !== letter) };
  }
}

test("a note reads each character as itself, alone and in a listed word", () => {
  const empty = week({ today: "wed", plan: [] });
  const { proposal } = propose("", accepted());
  const read = (note: string) => compare({ ...empty, note }, proposal, () => JSON.stringify(note));
  for (const { letter, forms } of characters()) {
    read(`so${letter}re`);
    read(`sore${letter}, ${letter}flu`);
    for (const form of new Set(forms.map((each) => each.toLowerCase()))) {
      const holders = form === "" ? [] : LISTED.filter((listed) => listed.includes(form));
      for (const holder of [holders[0], holders.at(-1), holders[holders.length >> 1]]) {
        if (holder !== undefined) read(`Ok, ${holder.replace(form, () => letter)} today`);
      }
    }
  }
});

test("a label reads each character as itself", () => {
  for (const { letter, forms } of characters()) {
    if (forms.length === 0) continue;
    // One syllable in seven is enough of the 11,000 that Hangul composes from its letters.
    if (letter >= "\uac00" && letter <= "\ud7a3" && letter.charCodeAt(0) % 7 !== 0) continue;
    for (const form of forms) comparePair(`b${letter}`, `b${form}`);
  }
});

const SEPARATORS = [
  ..."-_.,:;|/\\+~#@&=*!?$%^'\"`<>()[]{}",
  ...["", "--", "::", "->", "=>", "||", "&&", "__", "/", "·", "•", "–", "→", "\u200b", "undefined"],
];

test("two pairs of texts stay two pairs, however they read when joined", () => {
  for (const joint of [...SEPARATORS, " ", " - ", ", "]) {
    const [long, short]: string[] = [`b${joint}c`, `a${joint}b`];
    if (long === undefined || short === undefined) continue;
    if (isPlannedSessionId(long) && isPlannedSessionId(short)) {
      const hard = (["a", "b", "c", "d"] as const).map((type, index) => {
        return {
          type,
          sport: index % 2 === 0 ? gym : run,
          tier: "optional",
          ratings: legs(9),
        } as const;
      });
      const places = [
        ["thu 07:00", "thu 09:00", "sat 07:00", "sat 09:00"],
        ["thu 07:00", "fri 09:00", "sat 07:00", "sun 09:00"],
      ] as const;
      for (const [one, two, three, four] of places) {
        const request = week({
          today: "wed",
          blocked: [],
          plan: [
            { ...session("a", gym, one, 60, "key"), id: "a" as PlannedSessionId },
            { ...session("b", run, two, 60, "key"), id: sessionId(long) },
            { ...session("c", gym, three, 60, "key"), id: sessionId(short) },
            { ...session("d", run, four, 60, "key"), id: "c" as PlannedSessionId },
          ],
          past: hard,
        });
        const pairs = [["a", long] as const, [short, "c"] as const];
        for (const because of [[], [["a"]], [[long]], pairs, pairs.slice(0, 1), pairs.slice(1)]) {
          const exceptions = because.flatMap((ids) =>
            (["P1", "P2"] as const).map((rule) => {
              return {
                rule,
                sessionIds: ids.map((id) => id as PlannedSessionId),
                why: "Invented.",
              };
            }),
          );
          const { proposal } = propose("", accepted());
          compare(request, { ...proposal, exceptions }, () => `IDs joined by "${joint}"`);
        }
      }
    }
    if (!isSportName(short) || !isSessionType(long)) continue;
    const [one, other] = [named("a"), named(short)];
    const request = week({
      today: "wed",
      plan: [
        { ...session("one", one, "sat", 60, "optional"), sessionType: long },
        session("long-run", run, "sun", 60, "key"),
      ],
      past: [
        { type: "long run", sport: run, tier: "key", ratings: legs(9) },
        { type: "c", sport: other, tier: "supporting", ratings: legs(9) },
      ],
    });
    compare(request, propose("", accepted()).proposal, () => `labels joined by "${joint}"`);
  }
});

const MARKUP = [
  ...[
    "<b>",
    "</b>",
    "<!--",
    "-->",
    "`",
    "```",
    "**",
    "~~",
    "[",
    "](",
    ")",
    "https://",
    "www.",
    ".com",
  ],
  ...[
    "@",
    "#",
    "&nbsp;",
    "&amp;",
    "\\",
    "\\n",
    "%20",
    "{",
    "}",
    "$",
    ":)",
    "🤕",
    "❤️",
    "👍🏽",
    "«",
    "»",
  ],
];
const GAPS = [
  ...[" ", " ", " ", " ", "", "", "-", "_", ".", ",", "'", "’", "/", "\n", "\r\n", "\t", "\n\n"],
  ...[
    "\u00a0",
    "\u2009",
    "\u200b",
    "\u00ad",
    "\u2060",
    " - ",
    "... ",
    "? ",
    "! ",
    "; ",
    ": ",
    "\u2028",
  ],
];
const PLAIN = [
  ...[
    "no",
    "not",
    "pas",
    "sans",
    "without",
    "my",
    "the",
    "a",
    "in",
    "la",
    "à",
    "if",
    "in case of",
    "?",
  ],
  ...[
    "gym",
    "run",
    "Friday",
    "jeudi",
    "coach",
    "dog's",
    "ex",
    "post",
    "anti",
    "non",
    "pre",
    "auto",
  ],
  ...[
    "1",
    "2.5",
    "10",
    "x",
    "s",
    "t",
    "l",
    "d",
    "I",
    "can",
    "ok",
    "chest",
    "poitrine",
    "tight",
    "heart",
  ],
];

test("a note made of listed words, plain words, near words, markup, and signs", () => {
  const empty = week({ today: "wed", plan: [] });
  const { proposal } = propose("", accepted());
  let turn = 20_261_223;
  const pick = <T>(list: readonly T[]): T => {
    turn = (Math.imul(turn, 1_103_515_245) + 12_345) & 0x7fffffff;
    return list[(turn >> 8) % list.length] as T;
  };
  const near = LISTED.map((listed) => likenesses(listed));
  const pools: (() => string)[] = [
    () => pick(LISTED),
    () => pick(pick(near)),
    () => pick(PLAIN),
    () => pick(COMMON),
    () => pick(NEIGHBORS),
    () => pick(MARKUP),
  ];
  for (let count = 0; count < 300_000; count += 1) {
    let note = "";
    for (let left = 1 + (count % 9); left > 0; left -= 1) {
      const piece = pick(pools)();
      const shown = pick([
        piece,
        piece,
        piece.toUpperCase(),
        `${piece[0]?.toUpperCase()}${piece.slice(1)}`,
      ]);
      note += `${shown}${pick(GAPS)}`;
    }
    compare({ ...empty, note }, proposal, () => JSON.stringify(note));
  }
});

test("a reason or a note is blank only when it holds nothing but white space", () => {
  const broken = week({
    today: "wed",
    plan: [
      session("long-run", run, "sat", 60, "key"),
      session("hill-run", run, "sun", 60, "supporting"),
    ],
    past: ["long run", "hill run"].map((type) => {
      return { type, sport: run, tier: "key", ratings: legs(9) } as const;
    }),
  });
  const assume = [giveUp("hill-run")];
  const judge = (text: string) => {
    const reason = propose("", accepted(), { because: [because("P2 long-run", text)] });
    compare(broken, reason.proposal, () => `the reason ${JSON.stringify(text)}`);
    const noted = propose("", accepted(), { assume });
    compare({ ...broken, note: text }, noted.proposal, () => `the note ${JSON.stringify(text)}`);
  };
  for (const { letter } of characters()) judge(letter);
  const blanks = ["", " ", "\n", "\r\n", "\t", "\u00a0", "\u2028", "\ufeff", "\v", "\f"];
  const words = [
    "Rest",
    "ok",
    "-",
    ".",
    "0",
    "\u200b",
    "\u00ad",
    "1.",
    "* a",
    "// x",
    "<!-- x -->",
    "null",
  ];
  const pieces = [...blanks, ...words];
  for (const one of pieces) {
    for (const two of pieces) {
      for (const three of pieces) {
        judge(`${one}${two}${three}`);
        judge(`${one}\n${two}\n${three}`);
      }
    }
  }
  for (let length = 1; length <= 600; length += 1) {
    judge("a".repeat(length));
    judge(`${" ".repeat(length)}a`);
    judge(`${"\n".repeat(length)}a${" ".repeat(length)}`);
    judge(" ".repeat(length));
  }
});

const NO_REASONS = [
  ...["n/a", "N/A", "none", "None", "no reason", "aucune", "aucune raison", "because", "TBD", "?"],
  ...["see above", "same as above", "same", "idem", "ditto", "yes", "no", "ok", "why not", "just"],
  ...["The rule does not apply.", "Rule broken", "Exception", "Not needed", "I don't know", "null"],
  ...["The user asked for it", "The note asks for it", "undefined", "[object Object]", "{}", "[]"],
];

/** Every text and number anywhere in a value. */
function textsIn(value: unknown): string[] {
  if (typeof value === "string" || typeof value === "number") return [`${value}`];
  if (typeof value !== "object" || value === null) return [];
  return Object.values(value).flatMap(textsIn);
}

test("a sport with a name of its own is neither strength nor endurance, and no listed sport", () => {
  const names = [...SAME_MEANING.flat(), ...LABEL_WORDS, ...COMMON].filter(isSportName);
  const extra = [
    "trail",
    "running",
    "trail running club",
    "gymnasium",
    "boulder",
    "other",
    "climb",
  ];
  for (const name of new Set([...names, ...extra.filter(isSportName)])) {
    const theirs = named(name);
    for (const listed of [run, gym, climb]) {
      const request = week({
        today: "wed",
        blocked: [blocked("sun", theirs)],
        plan: [
          session("one", listed, "sat 09:00", 60, "key"),
          session("two", theirs, "sat 10:00", 60, "optional"),
          session("three", listed, "sun", 60, "optional"),
        ],
        past: [{ type: "two", sport: listed, tier: "optional", ratings: legs(9) }],
        note: "About this week",
      });
      for (const parts of [
        {},
        { edits: [drop("one"), drop("three")] },
        { assume: [add("four", theirs, "fri", 60)] },
        { assume: [add("four", listed, "sat", 60)], edits: [drop("one")] },
      ]) {
        const { proposal } = propose("", accepted(), parts);
        compare(request, proposal, () => `${name} beside ${listed.sport}`);
      }
    }
  }
});

test("a sport named with any letter is the same sport only up to case and accents", () => {
  const ranges = [
    [0x21, 0x24f],
    [0x370, 0x52f],
    [0x5d0, 0x5ea],
    [0x620, 0x64a],
    [0x1e00, 0x1fff],
    [0x900, 0x97f],
    [0xe01, 0xe4f],
    [0x3041, 0x30ff],
    [0x4e00, 0x4e80],
    [0xac00, 0xad00],
    [0xc591, 0xc600],
  ] as const;
  const isLetter = (text: string) => /[^\s\p{C}]/u.test(text);
  for (const [from, to] of ranges) {
    for (let code = from; code <= to; code += 1) {
      const letter = String.fromCodePoint(code);
      if (!isLetter(letter)) continue;
      // A Hangul syllable is one character made of letters, 28 and 588 apart when they share some.
      const near = [1, 2, 16, 28, 588].map((step) => String.fromCodePoint(code + step));
      const plain = letter.normalize("NFKD").replace(/\p{M}/gu, "");
      const forms = [letter.toUpperCase(), letter.toLowerCase(), plain, "a", "", "-"];
      for (const other of new Set([...forms, ...near.filter(isLetter)])) {
        const [mine, theirs] = [named(`b${letter}`), named(`b${other}`)];
        const request = week({
          today: "wed",
          blocked: [blocked("fri", theirs)],
          plan: [session("match", mine, "fri", 60, "supporting")],
        });
        compare(request, propose("", accepted()).proposal, () => `${letter} and ${other}`);
      }
    }
  }
});

test("a reason may say anything, also what the rule, the week, or the proposal already says", () => {
  const said = [...textsIn(RULES), ...LISTED, ...COMMON, ...NO_REASONS, ...SAME_MEANING.flat()];
  for (const { title, request, proposal } of SITUATIONS) {
    const { breaks } = checkProposal(request, { ...proposal, exceptions: [] });
    const reasons = breaks.flatMap(({ rule, sessionIds }) =>
      rule === "P1" || rule === "P2" || rule === "P3" ? [{ rule, sessionIds }] : [],
    );
    if (reasons.length === 0) continue;
    const own = [...textsIn(request), ...textsIn(proposal)];
    for (const text of new Set([...said, ...own, ...own.map((each) => `${each}.`)])) {
      for (const why of [text, text.toUpperCase()]) {
        const exceptions = reasons.map((each) => ({ ...each, why }));
        compare(request, { ...proposal, exceptions }, () => `${title}, because "${why}"`);
      }
    }
  }
});

test("a text counts to its last character, however long it is", () => {
  const empty = week({ today: "wed", plan: [] });
  const { proposal } = propose("", accepted());
  for (const length of [15, 16, 31, 32, 36, 63, 64, 100, 127, 128, 255, 256, 1000, 1024, 5000]) {
    const same = "x".repeat(length);
    comparePair(`${same}a`, `${same}b`);
    comparePair(`${same}a`, `${same}A`);
    comparePair(same, `${same}x`);
  }
  for (const length of [1_000, 9_990, 10_000, 65_530, 65_536, 100_000, 1_000_000]) {
    const filler = "no gym ".repeat(length / 7);
    for (const listed of ["sick", "chest pain", "malade", "ok"]) {
      const note = `${filler}${listed}`;
      compare({ ...empty, note }, proposal, () => `${length} characters and then ${listed}`);
    }
  }
});
