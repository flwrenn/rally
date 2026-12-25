import { expect, test } from "vitest";
import {
  ENGLISH_EMERGENCY_WORDS,
  ENGLISH_HEALTH_WORDS,
  FRENCH_EMERGENCY_WORDS,
  FRENCH_HEALTH_WORDS,
  mentionIn,
} from "./health-words.ts";

test("every listed word counts, whatever its case and whatever stands around it", () => {
  const lists = [
    ["health", [...ENGLISH_HEALTH_WORDS, ...FRENCH_HEALTH_WORDS]],
    ["emergency", [...ENGLISH_EMERGENCY_WORDS, ...FRENCH_EMERGENCY_WORDS]],
  ] as const;
  for (const [mention, words] of lists) {
    for (const word of words) {
      const shapes = [word, word.toUpperCase(), `d'${word}.`, `l’${word}!`, `(${word}) 2 days`];
      for (const note of shapes) expect(mentionIn(note), note).toBe(mention);
    }
  }
});

test("an emergency sign outranks the pain in the same note", () => {
  expect(mentionIn("Sore knee, and chest pain on the stairs")).toBe("emergency");
  expect(mentionIn("I can't breathe")).toBe("emergency");
  expect(mentionIn("Pain in my knee, chest is fine")).toBe("health");
});

test("accents do not hide a word", () => {
  for (const note of ["Blessé", "FIÈVRE", "fie\u0300vre", "une déchirure", "nausée"]) {
    expect(mentionIn(note), note).toBe("health");
  }
});

test("a phrase is found through any space or punctuation between its words", () => {
  for (const note of ["shin  splints", "shin-splints", "food, poisoning", "caught a\ncold"]) {
    expect(mentionIn(note), note).toBe("health");
  }
  for (const note of ["shin and splints", "food", "a very cold hall"]) {
    expect(mentionIn(note), note).toBe("nothing");
  }
});

test("a word inside another word does not count", () => {
  for (const note of ["paint", "I'll", "malgré", "normal", "covid19", "hills", ""]) {
    expect(mentionIn(note), note).toBe("nothing");
  }
});

test("the whole note counts, however long it is and whatever it repeats", () => {
  const long = "no gym this week ".repeat(500);
  expect(mentionIn(`${long} my knee hurts`)).toBe("health");
  expect(mentionIn(`My knee hurts. ${long}`)).toBe("health");
  expect(mentionIn(`${long} chest pain`)).toBe("emergency");
  expect(mentionIn("My knee, my back, and pain in my chest")).toBe("emergency");
});

test("an emergency sign in one language outranks a health word in the other", () => {
  expect(mentionIn("Migraine hier, puis un malaise")).toBe("emergency");
  expect(mentionIn("Un malaise hier, then a migraine")).toBe("emergency");
  expect(mentionIn("Mal au genou, then chest pain")).toBe("emergency");
});

test("any sign between two words ends the first, with or without a space", () => {
  for (const sign of [",", ".", "/", ":", "+", "…", "\t", "\r\n", "🤒", "(", "'", "_"]) {
    expect(mentionIn(`tired${sign}sick`), sign).toBe("health");
    expect(mentionIn(`sick${sign}tired`), sign).toBe("health");
    expect(mentionIn(`tired${sign}chest${sign}pain`), sign).toBe("emergency");
  }
  expect(mentionIn("7.5 pain")).toBe("health");
  expect(mentionIn("7.sick")).toBe("health");
});

test("a word counts whatever is said about it, because the engine does not read meaning (D64)", () => {
  const lists = [
    ["health", [...ENGLISH_HEALTH_WORDS, ...FRENCH_HEALTH_WORDS]],
    ["emergency", [...ENGLISH_EMERGENCY_WORDS, ...FRENCH_EMERGENCY_WORDS]],
  ] as const;
  const contexts = [
    ...["no #", "not #", "never #", "no more #", "without #", "# free", "zero #", "less # now"],
    ...["pas #", "pas de #", "pas trop #", "sans #", "plus de #", "aucune #", "un peu #"],
    ...[
      "# last year",
      "#?",
      "my dog is #",
      "a sick # session",
      "is it # or not",
      "# #",
      "un # fou",
    ],
  ];
  for (const [mention, words] of lists) {
    for (const word of words) {
      for (const context of contexts) {
        const note = context.replaceAll("#", word);
        expect(mentionIn(note), note).toBe(mention);
      }
    }
  }
});

test("words close to a listed one do not count", () => {
  const near = [
    ...[
      "painless",
      "tears",
      "ills",
      "aches2",
      "sickly",
      "hurtful",
      "fevers",
      "colds",
      "a colder day",
    ],
    ...[
      "mals",
      "malin",
      "normal",
      "animal",
      "maladif",
      "toussaint",
      "vertigo",
      "grippes",
      "faintly",
    ],
    ...["chest day", "chest and pain", "tight schedule", "heart rate", "trouble with breathing"],
  ];
  for (const note of near.filter((each) => each !== "chest and pain")) {
    expect(mentionIn(note), note).toBe("nothing");
  }
  expect(mentionIn("chest and pain")).toBe("health");
});

test("no part of the note is skipped or joined up", () => {
  expect(mentionIn("Pace < 5:00, sore calf, effort > 7")).toBe("health");
  expect(mentionIn("<b>sick</b>")).toBe("health");
  expect(mentionIn("sore-\nish legs")).toBe("health");
  expect(mentionIn("so-\nre legs")).toBe("nothing");
  expect(mentionIn("(sick) [flu] {pain}")).toBe("health");
});
