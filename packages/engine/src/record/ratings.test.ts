import { expect, test } from "vitest";
import { type BodyAreaRating, type Effort, isBodyAreaRating, isEffort } from "./ratings.ts";

const scales = [
  ["effort", isEffort],
  ["a body-area rating", isBodyAreaRating],
] as const;

for (const [name, guard] of scales) {
  test(`${name} is a whole number from 0 to 10`, () => {
    for (let rating = 0; rating <= 10; rating += 1) expect(guard(rating)).toBe(true);
    for (const rating of [-1, 11, 6.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(guard(rating)).toBe(false);
    }
  });

  test(`${name} rejects negative zero, which JSON would write back as 0`, () => {
    expect(guard(-0)).toBe(false);
  });

  test(`${name} is a number, not text that looks like one`, () => {
    for (const rating of ["7", undefined, null]) expect(guard(rating)).toBe(false);
  });
}

test("effort and a body-area rating are not interchangeable, so U1 can change one scale", () => {
  const seven = 7;
  if (!isEffort(seven) || !isBodyAreaRating(seven)) throw new Error("fixture is not a rating");
  const takesEffort = (effort: Effort) => effort;
  const takesRating = (rating: BodyAreaRating) => rating;
  const rating: BodyAreaRating = seven;
  const effort: Effort = seven;
  // @ts-expect-error a body-area rating is not effort
  takesEffort(rating);
  // @ts-expect-error effort is not a body-area rating
  takesRating(effort);
});
