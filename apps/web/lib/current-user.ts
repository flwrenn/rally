import { isUserId, type UserId } from "@rally/engine";

/** Who a request is from. A route handler gets this from `currentUser` and nowhere else (boundary 5). */
export type CurrentUser =
  | { readonly kind: "signed-in"; readonly userId: UserId }
  | { readonly kind: "signed-out" };

// Rally has one user until sign-in at milestone 6 (T8). Stored sessions carry
// this id, so it changes only together with the rows that hold it.
const ONE_USER_ID = "first-user";

/**
 * The local receipt import has no request. When sign-in arrives, it will
 * need an explicit owner before it can import into a multi-user database.
 */
export async function currentUser(_request: Request | undefined): Promise<CurrentUser> {
  if (!isUserId(ONE_USER_ID)) throw new Error("the engine refused the one user's id");
  return { kind: "signed-in", userId: ONE_USER_ID };
}
