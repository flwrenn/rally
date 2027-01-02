import { expect, test } from "vitest";
import {
  type Assumption,
  checkProposal,
  type Edit,
  type Proposal,
  type ReplanRequest,
  RULES,
  type Verdict,
} from "../index.ts";
import { toDay } from "../replan/request.ts";
import { isBlank } from "../replan/week.ts";
import { SCENARIOS } from "../scenarios/index.ts";
import { generateWeek } from "./generate-week.ts";

const WEEKS = 8_000;
/** A week with more ways to edit it than this is left out, to keep the test quick. */
const MOST_WAYS = 20_000;

type Week = { readonly request: ReplanRequest; readonly assumptions: readonly Assumption[] };

/** Without a note there is nothing that an assumption could come from (D63). */
function toWeek(request: ReplanRequest, { assumptions }: Proposal): Week {
  return { request, assumptions: isBlank(request.note ?? "") ? [] : assumptions };
}

/** Judges the edits with no reason for a preference, so the breaks of a sound week name those alone. */
function judge({ request, assumptions }: Week, edits: readonly Edit[]): Verdict {
  const proposal = { idea: "keep-everything", assumptions, edits, exceptions: [] } as const;
  return checkProposal(
    { ...request, continuesPastEmergency: true },
    { ...proposal, noteMentions: "nothing" },
  );
}

/** The engine judges the preferences last, so a break of one means that every limit holds. */
function breaksNoLimit({ breaks }: Verdict): boolean {
  return breaks.every(({ rule }) => RULES[rule].kind === "preference");
}

/** The sessions that no edit may touch: the done ones, the ones that have started, and the note's. */
function settledIn({ request, assumptions }: Week): ReplanRequest["plan"] {
  const { requestedOn, requestedAt, logged, plan } = request;
  return plan.filter(
    ({ id, date, start }) =>
      logged.some(({ plannedSessionId }) => plannedSessionId === id) ||
      (date === requestedOn && start !== undefined && start < requestedAt) ||
      assumptions.some((each) => each.kind === "put" && each.sessionId === id),
  );
}

/** Whether what the note asks for could hold with no blocked time and nothing else to do, and L1 allows it. */
function noteCanHold(week: Week): boolean {
  const request = { ...week.request, blocked: [], plan: settledIn(week) };
  const isAllowed = judge(week, []).breaks.every(({ rule }) => rule !== "L1");
  return isAllowed && breaksNoLimit(judge({ ...week, request }, []));
}

/** What to try with each session. Dropping only makes a week easier, except for a key session. */
function waysToEdit(week: Week): (Edit | undefined)[][] {
  const { plan, requestedOn, weekStart } = week.request;
  const settled = settledIn(week);
  const days = Array.from({ length: 7 }, (_, index) => toDay(weekStart, index));
  const daysLeft = days.filter((date) => date >= requestedOn);
  return plan.map((session) => {
    if (settled.includes(session) || session.date < requestedOn) return [undefined];
    const shared = { sessionId: session.id, reason: "A reason." };
    const drop = { kind: "drop", ...shared } as const;
    if (session.fixed) return [undefined, drop];
    // A session of today may be over, and then no edit may touch it (D99).
    if (session.tier !== "key") return session.date === requestedOn ? [drop, undefined] : [drop];
    return [
      drop,
      undefined,
      ...daysLeft.map((date) => ({ kind: "move", ...shared, date }) as const),
    ];
  });
}

function hasWayOut(week: Week, ways = waysToEdit(week), edits: readonly Edit[] = []): boolean {
  const [next, ...rest] = ways;
  if (next === undefined) return breaksNoLimit(judge(week, edits));
  return next.some((edit) => hasWayOut(week, rest, edit ? [...edits, edit] : edits));
}

/** Says whether the week counts, and fails when only the lighter week could be accepted. */
function counts(week: Week, title: string): boolean {
  const ways = waysToEdit(week).reduce((product, { length }) => product * length, 1);
  if (ways > MOST_WAYS || !noteCanHold(week)) return false;
  if (!hasWayOut(week)) expect.fail(`${title}: every proposal breaks a limit`);
  return true;
}

test("a generated week always has a proposal that breaks no limit", () => {
  let judged = 0;
  for (let seed = 1; seed <= WEEKS; seed += 1) {
    const { request, proposal } = generateWeek(seed);
    if (counts(toWeek(request, proposal), `week ${seed}`)) judged += 1;
  }
  expect(judged).toBeGreaterThan(WEEKS * 0.9);
});

test("an example week always has a proposal that breaks no limit", () => {
  let judged = 0;
  for (const { id, request, cases } of SCENARIOS) {
    for (const { title, proposal } of cases) {
      if (counts(toWeek(request, proposal), `${id}, ${title}`)) judged += 1;
    }
  }
  expect(judged).toBeGreaterThan(200);
});
