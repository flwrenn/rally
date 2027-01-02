import { expect, test } from "vitest";
import type { SessionType } from "../record/sport.ts";
import {
  accepted,
  because,
  giveUp,
  gym,
  move,
  named,
  type Past,
  propose,
  rejected,
  run,
  session,
  slot,
  week,
  without,
} from "../scenarios/build.ts";
import { check } from "../testing/check.ts";
import { mentionIn } from "./health-words.ts";

// The engine compares text by letter case and accents only (D65), and reads
// every part of a note (D64). These tables hold what a cleverer comparison
// would get wrong.

const legs = (rating: number) => [{ legs: rating }, { legs: rating }, { legs: rating }];
const hardLongRuns: Past = { type: "long run", sport: run, tier: "key", ratings: legs(9) };
const long = "a very long label that goes on and on for well over sixty characters in all";

const APART: readonly (readonly [string, string])[] = [
  ["water polo", "waterpolo"],
  ["water polo", "water-polo"],
  ["water polo", "water_polo"],
  ["water polo", "polo water"],
  ["water polo", "water"],
  ["water polo", "polo"],
  ["water polo", "water polo 2"],
  ["ju-jitsu", "jujitsu"],
  ["e-bike", "ebike"],
  ["5 x 5", "5x5"],
  ["zone 1", "zone 01"],
  ["zone 1", "zone 1.0"],
  ["zone 1", "zone i"],
  ["zone 9", "zone 10"],
  ["10", "1e1"],
  ["1000", "1,000"],
  ["row!", "row"],
  ["row.", "row"],
  ["row?", "row"],
  ["row (hard)", "row"],
  ["row (hard)", "row hard"],
  ["row / swim", "row swim"],
  ["row/swim", "row swim"],
  ["row & swim", "row and swim"],
  ["row + swim", "row swim"],
  ["#row", "row"],
  ["@row", "row"],
  ["*row*", "row"],
  ["'row'", "row"],
  ["row 🚣", "row"],
  ["🚣", "🏊"],
  ["rows", "row"],
  ["rowing", "row"],
  ["rower", "row"],
  ["the row", "row"],
  ["my row", "row"],
  ["rrow", "row"],
  ["rwo", "row"],
  ["r.o.w", "row"],
  ["l'effort", "leffort"],
  ["l'effort", "l’effort"],
  ["l'effort", "effort"],
  ["cœur", "coeur"],
  ["straße", "strasse"],
  ["søvn", "sovn"],
  ["vo₂", "vo2"],
  ["ﬁt", "fit"],
  ["еasy", "easy"],
  ["row\u200b", "row"],
  ["ro\u00adw", "row"],
  [`${long} one`, `${long} two`],
  [`one ${long}`, `two ${long}`],
];

test("two names of a sport, or two session types, are one only up to case and accents", () => {
  for (const [one, other] of APART) {
    for (const [mine, theirs] of [
      [one, other],
      [other, one],
    ] as const) {
      const sport = named(mine);
      const court = week({
        today: "wed",
        slots: [
          slot("tue-pm", "18:00", "19:00", sport),
          slot("thu-pm", "18:00", "19:00", named(theirs)),
          slot(
            "fri-pm",
            "18:00",
            "19:00",
            named(mine.toUpperCase().toLowerCase() === mine ? mine.toUpperCase() : mine),
          ),
        ],
        plan: [session("match", sport, "tue-pm", 60, "supporting")],
      });
      check(
        court,
        propose(`${mine}, and ${theirs}`, rejected("L3 match"), {
          edits: [move("match", "thu-pm")],
        }),
        propose(`${mine}, in capitals`, accepted(), { edits: [move("match", "fri-pm")] }),
      );
      const planned = session("hill-run", run, "sun-am", 60, "optional");
      const typed = (type: string) =>
        week({
          today: "wed",
          plan: [
            { ...planned, sessionType: mine as SessionType },
            session("long-run", run, "sat-am", 60, "key"),
          ],
          past: [hardLongRuns, { type, sport: run, tier: "supporting", ratings: legs(9) }],
        });
      check(typed(theirs), propose(`type ${mine}, and ${theirs}`, accepted()));
      check(typed(mine), propose(`type ${mine}`, rejected("P2 hill-run long-run")));
    }
  }
});

test("an ID names one session or slot, letter for letter", () => {
  const id = "séance-1";
  const alike = [
    "SÉANCE-1",
    "Séance-1",
    "seance-1",
    "séance-1".normalize("NFD"),
    "séance-01",
    "séance-10",
    "séance-1.0",
    "séance1",
    "séance_1",
    "séance-",
    "séance",
    "1",
    "xséance-1",
  ];
  const request = week({
    today: "wed",
    slots: [
      slot("tue-pm", "18:00", "19:00", gym),
      slot("sat-éa", "09:00", "11:00", run, gym),
      slot("sun-am", "09:00", "11:00", run, gym),
    ],
    plan: [session(id, run, "sat-éa", 60, "key"), session("late", run, "sun-am", 60, "key")],
    past: [
      { type: "séance", sport: run, tier: "key", ratings: legs(9) },
      { type: "late", sport: run, tier: "key", ratings: legs(9) },
    ],
    note: "About this week",
  });
  const broken = `P2 ${id} late` as const;
  check(
    request,
    propose("the ID itself in a reason", accepted(broken), { because: [because("P2", id)] }),
    propose("the ID itself given up", accepted(), { assume: [giveUp(id)] }),
    propose("the slot itself taken away", rejected(`L3 ${id}`), { assume: [without("sat-éa")] }),
  );
  for (const other of alike) {
    check(
      request,
      propose(`${other} in a reason`, rejected(broken), { because: [because("P2", other)] }),
      propose(`${other} given up`, rejected(broken), { assume: [giveUp(other)] }),
      propose(`${other} moved`, rejected(`L1 ${other}`), { edits: [move(other, "sun-am")] }),
    );
  }
  for (const other of [
    "sat-ea",
    "SAT-ÉA",
    "sat-éa".normalize("NFD"),
    "sat-éa2",
    "sat-é",
    "satéa",
  ]) {
    check(
      request,
      propose(`slot ${other} taken away`, rejected(broken), { assume: [without(other)] }),
      propose(`a move to slot ${other}`, rejected(`L3 ${id}`), { edits: [move(id, other)] }),
    );
  }
});

test("a listed word counts wherever it stands in the note", () => {
  const places = [
    ...[
      "https://x.y/¤",
      "http://x.y/a?b=¤&c",
      "www.¤.com",
      "¤@x.y",
      "x@¤.y",
      "ftp://¤",
      "/tmp/¤.txt",
    ],
    ...[
      '"¤"',
      "'¤'",
      "“¤”",
      "‘¤’",
      "«¤»",
      "(¤)",
      "[¤]",
      "{¤}",
      "<¤>",
      "</¤>",
      "<a href='¤'>",
      "&¤;",
    ],
    ...[
      "*¤*",
      "_¤_",
      "~~¤~~",
      "`¤`",
      "```\n¤\n```",
      "<!-- ¤ -->",
      "// ¤",
      "/* ¤ */",
      "-- ¤",
      "%¤%",
    ],
    ...[
      "#¤",
      "@¤",
      "$¤",
      "\\¤",
      "# ¤",
      "¤ #tag",
      "|¤|",
      "> ¤",
      "- ¤",
      "1. ¤",
      "PS: ¤",
      "Re: ¤",
      "-- \n¤",
      "[x](¤)",
    ],
    ...[
      "if ¤ then rest",
      "tomorrow ¤",
      "last week ¤",
      "my dog is ¤",
      "12/03 ¤",
      "10:30 ¤",
      "5km ¤",
    ],
    ...[
      "A.¤.B",
      "¤...",
      "¤!!!",
      "??¤",
      "¤\n\n\n",
      "\n\n\n¤",
      "\t¤\t",
      "¤ 10",
      "10 ¤",
      "ok ¤ ok ¤ ok",
    ],
    ...[
      "Mr. ¤",
      "Dr ¤",
      "the word ¤ is not mine",
      "not ¤",
      "no, ¤ since noon",
      "the ¤'s back",
      "¤’s gone",
      "¤'d",
      "¤-ish",
      "¤-free",
      "anti-¤",
      "non-¤",
      "¤/¤",
      "j'¤",
      "qu’¤",
      "¤s ¤",
      "book: “How to be ¤”",
    ],
  ];
  for (const word of ["sick", "Sick", "SICK", "sIcK", "douleur", "mal", "a cold", "shin splints"]) {
    for (const place of places) {
      const note = place.replaceAll("¤", () => word);
      expect(mentionIn(note), note).toBe("health");
    }
  }
  for (const word of [
    "chest pain",
    "Chest Pain",
    "malaise",
    "can't breathe",
    "mal à la poitrine",
  ]) {
    for (const place of places) {
      const note = place.replaceAll("¤", () => word);
      expect(mentionIn(note), note).toBe("emergency");
    }
  }
});
