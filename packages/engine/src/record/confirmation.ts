import type { Instant } from "./time.ts";

/**
 * Whether the app may use a piece of the record (boundary 9, D9). What the
 * user entered by hand is usable as it arrives. What the AI extracted is
 * unconfirmed until the user confirms it once.
 */
export type Confirmation = UsableConfirmation | Unconfirmed;

export type UsableConfirmation =
  | { readonly kind: "entered" }
  | { readonly kind: "confirmed"; readonly confirmedAt: Instant };

export type Unconfirmed = { readonly kind: "unconfirmed" };
