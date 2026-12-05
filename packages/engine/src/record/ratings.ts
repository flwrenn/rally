// Effort and the body-area ratings share a scale today, and each has its own
// type and guard so that U1 can give the body areas a different scale without
// touching effort.

/** How hard a session was overall, a whole number from 0 to 10 (D10, D13). */
export type Effort = number & { readonly __brand: "Effort" };

/** How hard a session was for one body area, a whole number from 0 to 10 (D13). */
export type BodyAreaRating = number & { readonly __brand: "BodyAreaRating" };

/** Each rating is optional on its own. Only a climbing session may rate fingers. */
export type BodyAreaRatings = {
  readonly breathing?: BodyAreaRating;
  readonly legs?: BodyAreaRating;
  readonly upperBody?: BodyAreaRating;
  readonly fingers?: BodyAreaRating;
};

// JSON.parse("-0") yields -0, which JSON.stringify writes back as 0, so -0
// would not come back unchanged from storage.
function isWholeFrom0To10(value: unknown): boolean {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 10 &&
    !Object.is(value, -0)
  );
}

export function isEffort(value: unknown): value is Effort {
  return isWholeFrom0To10(value);
}

export function isBodyAreaRating(value: unknown): value is BodyAreaRating {
  return isWholeFrom0To10(value);
}
