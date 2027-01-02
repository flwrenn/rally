import { expect, test } from "vitest";
import {
  isSameSport,
  isSessionType,
  isSport,
  isSportName,
  type SessionSport,
  SPORTS,
} from "./sport.ts";

test("the sports are trail running, gym, bouldering, and any other sport", () => {
  expect([...SPORTS].sort()).toEqual(["bouldering", "gym", "other", "trail-running"]);
  for (const sport of SPORTS) expect(isSport(sport)).toBe(true);
  for (const sport of ["Gym", "running", "climbing", ""]) expect(isSport(sport)).toBe(false);
});

test("a session type is a one-line label with single spaces", () => {
  for (const label of ["easy run", "Limit bouldering", "4×4s", "Club intervals"]) {
    expect(isSessionType(label)).toBe(true);
  }
  for (const label of ["", " easy run", "easy run ", "easy  run", "easy\trun", "easy\nrun"]) {
    expect(isSessionType(label)).toBe(false);
  }
  for (const value of [undefined, null, 7]) {
    expect(isSessionType(value)).toBe(false);
    expect(isSportName(value)).toBe(false);
    expect(isSport(value)).toBe(false);
  }
});

test("another sport is named by the user, with the same label rules as a session type", () => {
  for (const name of ["padel", "Road cycling", "Ski touring", "\ud83e\uddd7 climbing"]) {
    expect(isSportName(name)).toBe(true);
  }
  for (const name of ["", " padel", "road  cycling", "ski\ntouring", "padel\ud800", "Other"]) {
    expect(isSportName(name)).toBe(false);
  }
});

test("the type keeps the user's own name only on another sport", () => {
  const name = "Padel";
  if (!isSportName(name)) throw new Error("fixture is not a sport name");
  const other = { sport: "other" as const, sportName: name } satisfies SessionSport;
  // @ts-expect-error a sport rally has takes no name of its own
  const renamed: SessionSport = { ...other, sport: "gym" };
  // @ts-expect-error another sport needs its name
  const nameless: SessionSport = { sport: "other" };
  expect([renamed, nameless]).toHaveLength(2);
});

test("another sport cannot take the name of a sport rally has, so its history does not split", () => {
  for (const name of ["Bouldering", "gym", "GYM", "trail running", "Trail-Running"]) {
    expect(isSportName(name)).toBe(false);
  }
});

test("accents do not tell two sports apart, and the marks of other scripts do", () => {
  const named = (sportName: string): SessionSport => {
    if (!isSportName(sportName)) throw new Error("fixture is not a sport name");
    return { sport: "other", sportName };
  };
  const areOne = (a: string, b: string) => isSameSport(named(a), named(b));
  expect(areOne("Pádel", "padel")).toBe(true);
  expect(areOne("e\u0301scalade", "Escalade")).toBe(true);
  // The breve of the Cyrillic letter is an accent, however the letter is written.
  expect(areOne("Йога", "иога")).toBe(true);
  expect(areOne("Йога".normalize("NFD"), "йога")).toBe(true);
  // Polo and pool in Hindi, and two words of Japanese that a voicing mark tells apart.
  expect(areOne("पोलो", "पूल")).toBe(false);
  expect(areOne("ガス", "カス")).toBe(false);
});
