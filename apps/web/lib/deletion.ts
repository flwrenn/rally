import { z } from "zod";
import { revision } from "./planned-session";

/** The session that a DELETE names in its address, and the revision it saw. */
export function parseDeletion<Id extends string>(
  request: Request,
  isId: (value: unknown) => value is Id,
) {
  const named = z.strictObject({
    id: z.unknown().refine(isId),
    revision: z.string().regex(/^\d+$/).transform(Number).pipe(revision),
  });
  return named.safeParse(Object.fromEntries(new URL(request.url).searchParams));
}
