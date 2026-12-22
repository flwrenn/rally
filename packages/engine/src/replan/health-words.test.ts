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
  for (const note of ["shin  splints", "shin-splints", "food, poisoning", "a\ncold"]) {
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
