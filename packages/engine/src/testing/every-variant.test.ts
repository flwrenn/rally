import { expect, test } from "vitest";
import { type Proposal, type ReplanRequest, toReplanRequest } from "../index.ts";
import { compare } from "./compare.ts";
import { NOTE, SITUATIONS } from "./situations.ts";

// Every example week with one or two parts less, twice, or in another order.
// The checker says what the verdict is then.

type Asked = { readonly request: ReplanRequest; readonly proposal: Proposal };
type Change = { readonly name: string; readonly apply: (asked: Asked) => Asked };

const IN_REQUEST = ["blocked", "plan", "logged", "earlierPlan", "nextPlan"] as const;
const IN_PROPOSAL = ["assumptions", "edits", "exceptions"] as const;

/** A list without one part, with it twice, or with it at the other end. */
const WAYS: Record<string, (list: readonly unknown[], at: number) => unknown[]> = {
  without: (list, at) => list.filter((_, index) => index !== at),
  twice: (list, at) => [...list, list[at]],
  first: (list, at) => [list[at], ...list.filter((_, index) => index !== at)],
};

function changesOf({ request, proposal }: Asked): Change[] {
  const lists = [
    ...IN_REQUEST.map((key) => ({ key, list: request[key] as readonly unknown[] })),
    ...IN_PROPOSAL.map((key) => ({ key, list: proposal[key] as readonly unknown[] })),
  ];
  return lists.flatMap(({ key, list }) =>
    // The first parts are enough of the blocked times, because the others are alike.
    [...list.keys()].slice(0, 6).flatMap((at) =>
      Object.entries(WAYS).map(([way, change]): Change => {
        const inRequest = IN_REQUEST.some((each) => each === key);
        return {
          name: `${key} ${at} ${way}`,
          apply: (asked) => {
            const from = inRequest ? asked.request : asked.proposal;
            const changed = change((from as unknown as Record<string, unknown[]>)[key] ?? [], at);
            const kept = changed.filter((each) => each !== undefined);
            return inRequest
              ? { ...asked, request: { ...asked.request, [key]: kept } }
              : { ...asked, proposal: { ...asked.proposal, [key]: kept } };
          },
        };
      }),
    ),
  );
}

test("every example week with one or two parts less, twice, or in another order", () => {
  let judged = 0;
  for (const [turn, { title, request, proposal }] of SITUATIONS.entries()) {
    const asked = { request: { ...request, note: request.note ?? NOTE }, proposal };
    const changes = changesOf(asked);
    const judge = (changed: Asked, names: string) => {
      const parsed = toReplanRequest(changed.request);
      if (!parsed.ok) return;
      judged += 1;
      compare(parsed.value, changed.proposal, () => `${title}: ${names}`);
    };
    for (const [at, one] of changes.entries()) {
      const once = one.apply(asked);
      judge(once, one.name);
      for (const [index, other] of changes.entries()) {
        if ((turn + at + index) % 4 === 0) judge(other.apply(once), `${one.name}, ${other.name}`);
      }
    }
  }
  expect(judged).toBeGreaterThan(50_000);
});

test("a verdict depends on the week and the proposal alone, and changes neither", () => {
  for (const { title, request, proposal } of SITUATIONS) {
    const before = JSON.stringify({ request, proposal });
    compare(request, proposal, () => title);
    expect(JSON.stringify({ request, proposal }), title).toBe(before);
  }
});
