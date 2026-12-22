import { expect, test } from "vitest";
import { ENGLISH_HEALTH_WORDS, FRENCH_HEALTH_WORDS, mentionsHealth } from "./health-words.ts";

test("every listed word stops, whatever its case and whatever stands around it", () => {
  for (const word of [...ENGLISH_HEALTH_WORDS, ...FRENCH_HEALTH_WORDS]) {
    for (const note of [word, word.toUpperCase(), `d'${word}.`, `l’${word}!`, `(${word}) 2 days`]) {
      expect(mentionsHealth(note), note).toBe(true);
    }
  }
});

test("accents do not hide a word", () => {
  for (const note of ["Blessé", "FIÈVRE", "fie\u0300vre", "une déchirure", "nausée"]) {
    expect(mentionsHealth(note), note).toBe(true);
  }
});

test("a phrase is found through any space or punctuation between its words", () => {
  for (const note of ["shin  splints", "shin-splints", "food, poisoning", "a\ncold"]) {
    expect(mentionsHealth(note), note).toBe(true);
  }
  for (const note of ["shin and splints", "food", "a very cold hall"]) {
    expect(mentionsHealth(note), note).toBe(false);
  }
});

test("a word inside another word does not count", () => {
  for (const note of ["paint", "I'll", "malgré", "normal", "covid19", "hills", ""]) {
    expect(mentionsHealth(note), note).toBe(false);
  }
});
