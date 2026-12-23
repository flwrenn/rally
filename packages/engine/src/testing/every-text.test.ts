import { test } from "vitest";
import {
  type Assumption,
  type Edit,
  isSessionType,
  isSlotId,
  isSportName,
  type PlannedSessionId,
  type SessionSport,
  type SessionType,
  type SlotId,
} from "../index.ts";
import {
  accepted,
  because,
  done,
  drop,
  giveUp,
  gym,
  move,
  named,
  propose,
  run,
  session,
  sessionId,
  slot,
  week,
  without,
  withSession,
} from "../scenarios/build.ts";
import { compare } from "./compare.ts";
import { COMMON, LABEL_WORDS, LISTED, NEIGHBORS } from "./words.ts";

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

const legs = (rating: number) => [{ legs: rating }, { legs: rating }, { legs: rating }];

/** One sport in the plan and another one everywhere else that a sport can stand. */
function compareSports(mine: SessionSport, theirs: SessionSport, title: string): void {
  const slots = [
    slot("tue-pm", "18:00", "19:00", mine),
    slot("fri-pm", "18:00", "19:00", theirs),
    slot("sat-am", "09:00", "11:00", mine, run),
    slot("sun-am", "09:00", "11:00", theirs, run),
  ];
  const request = week({
    today: "wed",
    slots,
    plan: [
      session("match", mine, "tue-pm", 60, "supporting"),
      session("main", mine, "sat-am", 60, "key"),
      session("other", theirs, "sun-am", 60, "optional"),
    ],
    past: [
      { type: "main", sport: theirs, tier: "supporting", ratings: legs(9) },
      { type: "x", sport: theirs, tier: "optional", ratings: legs(9) },
    ],
    note: "About this week",
  });
  const proposals: { edits?: Edit[]; assume?: Assumption[] }[] = [
    {},
    { edits: [move("match", "fri-pm")] },
    { edits: [drop("main")] },
    { assume: [without("sat-am", theirs)] },
    { assume: [withSession("new", mine, "fri-pm", 60, "minutes", "sessionType")] },
  ];
  for (const parts of proposals) {
    compare(
      request,
      propose("", accepted(), parts).proposal,
      () => `${title} ${JSON.stringify(parts)}`,
    );
  }
}

/** One session type in the plan and another one in the logged sessions. */
function compareTypes(mine: SessionType, theirs: SessionType, title: string): void {
  const request = week({
    today: "wed",
    plan: [
      session("long-run", run, "sat-am", 60, "key"),
      { ...session("next", run, "sun-am", 60, "optional"), sessionType: mine },
    ],
    past: [
      { type: "long run", sport: run, tier: "key", ratings: legs(9) },
      { type: theirs, sport: run, tier: "supporting", ratings: legs(9) },
    ],
    note: "About this week",
  });
  compare(request, propose("", accepted()).proposal, () => title);
  const added = withSession("new", run, "thu-pm", 60, "sessionType");
  const joining = added.kind === "add-session" ? added.session : undefined;
  if (joining === undefined) return;
  const assume: Assumption[] = [
    { kind: "add-session", session: { ...joining, sessionType: mine } },
  ];
  compare(request, propose("", accepted(), { assume }).proposal, () => `${title}, named`);
}

/** Two sessions and two slots with one ID each, in every place where an ID can stand. */
function compareIds(mine: string, theirs: string, title: string): void {
  const slots = [
    { ...slot("sat-am", "09:00", "11:00", run, gym), id: mine as SlotId },
    { ...slot("sun-am", "09:00", "11:00", run, gym), id: theirs as SlotId },
    slot("thu-pm", "18:00", "20:00", run, gym),
  ];
  const [one, other] = [mine, theirs].map((id) => id as PlannedSessionId);
  if (one === undefined || other === undefined) return;
  const named = (id: string, at: string) => {
    const added = withSession("new", run, at, 60);
    if (added.kind !== "add-session") return added;
    return { ...added, session: { ...added.session, id: id as PlannedSessionId } };
  };
  const first = session("one", run, "sat-am", 60, "key");
  const second = session("one", run, "sun-am", 60, "optional");
  const base = {
    today: "wed",
    slots,
    past: [{ type: "one", sport: run, tier: "key", ratings: legs(9) }],
    note: "About this week",
  } as const;
  const both = week({
    ...base,
    plan: [
      { ...first, id: one, slotId: mine as SlotId },
      { ...second, id: other, slotId: theirs as SlotId },
    ],
  });
  const alone = week({
    ...base,
    plan: [{ ...first, id: one, slotId: mine as SlotId }],
    logged: [done(mine, { on: "tue", legs: 3 })],
  });
  const proposals: Parameters<typeof propose>[2][] = [
    {},
    { because: [because("P2", mine)] },
    { because: [because("P2", theirs)] },
    { edits: [drop(mine)] },
    { edits: [drop(theirs)] },
    { edits: [drop(mine), move(theirs, "thu-pm")] },
    { edits: [move(mine, theirs)] },
    { edits: [move(theirs, mine), move(mine, "thu-pm")] },
    { assume: [giveUp(mine)] },
    { assume: [giveUp(theirs)] },
    { assume: [without(mine)] },
    { assume: [without(theirs)] },
    { assume: [named(theirs, "thu-pm")] },
    { assume: [named(mine, theirs)] },
  ];
  for (const parts of proposals) {
    const said = () => `${title} ${JSON.stringify(parts)}`;
    compare(both, propose("", accepted(), parts).proposal, said);
    compare(alone, propose("", accepted(), parts).proposal, () => `${said()}, alone`);
  }
}

function comparePair(mine: string, theirs: string): void {
  const title = `${JSON.stringify(mine)} and ${JSON.stringify(theirs)}`;
  if (isSportName(mine) && isSportName(theirs)) compareSports(named(mine), named(theirs), title);
  if (isSessionType(mine) && isSessionType(theirs)) compareTypes(mine, theirs, title);
  if (mine !== theirs && isSlotId(mine) && isSlotId(theirs)) compareIds(mine, theirs, title);
}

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
    if (isSlotId(long) && isSlotId(short)) {
      const slots = [
        slot("thu-am", "07:00", "09:00", gym),
        slot("thu-pm", "09:00", "11:00", run),
        slot("sat-am", "07:00", "09:00", gym),
        slot("sat-pm", "09:00", "11:00", run),
      ];
      const plan = [
        { ...session("a", gym, "thu-am", 60, "key"), id: "a" as PlannedSessionId },
        { ...session("b", run, "thu-pm", 60, "key"), id: sessionId(long) },
        { ...session("c", gym, "sat-am", 60, "key"), id: sessionId(short) },
        { ...session("d", run, "sat-pm", 60, "key"), id: "c" as PlannedSessionId },
      ];
      const hard = (["a", "b", "c", "d"] as const).map((type, index) => {
        return {
          type,
          sport: index % 2 === 0 ? gym : run,
          tier: "optional",
          ratings: legs(9),
        } as const;
      });
      const apart = week({ today: "wed", slots, plan });
      const [thu, , sat] = slots;
      const lateSlots = [
        slot("fri-pm", "09:00", "11:00", run),
        slot("sun-pm", "09:00", "11:00", run),
      ];
      const [friday, sunday] = lateSlots;
      if (!thu || !sat || !friday || !sunday) throw new Error("a slot is missing");
      const inARow = week({
        today: "wed",
        slots: [thu, friday, sat, sunday],
        plan: plan.map((each, index) => {
          const at = [thu, friday, sat, sunday][index] ?? thu;
          return { ...each, date: at.date, slotId: at.id };
        }),
        past: hard,
      });
      for (const request of [apart, inARow]) {
        for (const because of [[], ["a"], [long], [short], ["c"], ["a", short]]) {
          const exceptions = because.flatMap((id) =>
            (["P1", "P2"] as const).map((rule) => {
              return { rule, sessionId: id as PlannedSessionId, why: "Invented." };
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
      slots: [slot("sat-am", "09:00", "11:00", one, run), slot("sun-am", "09:00", "11:00", run)],
      plan: [
        { ...session("one", one, "sat-am", 60, "optional"), sessionType: long },
        session("long-run", run, "sun-am", 60, "key"),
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
      session("long-run", run, "sat-am", 60, "key"),
      session("hill-run", run, "sun-am", 60, "supporting"),
    ],
    past: ["long run", "hill run"].map((type) => {
      return { type, sport: run, tier: "key", ratings: legs(9) } as const;
    }),
  });
  const assume = [giveUp("hill-run")];
  const judge = (text: string) => {
    const reason = propose("", accepted(), { because: [because("P2", "long-run", text)] });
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
