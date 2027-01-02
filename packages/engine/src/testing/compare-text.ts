import {
  type Assumption,
  type Edit,
  isPlannedSessionId,
  isSessionType,
  isSportName,
  type PlannedSessionId,
  type SessionSport,
  type SessionType,
} from "../index.ts";
import {
  accepted,
  add,
  block,
  blocked,
  cannotAttend,
  done,
  drop,
  giveUp,
  gym,
  move,
  NIGHTS,
  named,
  propose,
  put,
  run,
  session,
  skip,
  substitute,
  week,
} from "../scenarios/build.ts";
import { compare } from "./compare.ts";

export const legs = (rating: number) => [{ legs: rating }, { legs: rating }, { legs: rating }];

/** One sport in the plan and another one everywhere else that a sport can stand. */
function compareSports(mine: SessionSport, theirs: SessionSport, title: string): void {
  const request = week({
    today: "wed",
    blocked: [...NIGHTS, blocked("fri", mine)],
    plan: [
      session("match", mine, "tue", 60, "supporting"),
      session("main", mine, "sat", 60, "key"),
      session("other", theirs, "sun", 60, "optional"),
    ],
    past: [
      { type: "main", sport: theirs, tier: "supporting", ratings: legs(9) },
      { type: "x", sport: theirs, tier: "optional", ratings: legs(9) },
    ],
    note: "About this week",
  });
  const proposals: { edits?: Edit[]; assume?: Assumption[] }[] = [
    {},
    { edits: [move("match", "fri")] },
    { edits: [move("other", "fri")] },
    { edits: [drop("main")] },
    { assume: [block("sat", theirs)] },
    { assume: [add("new", mine, "thu", 60, { fromLogs: ["minutes", "sessionType"] })] },
    // A second session of a sport on one day, if the two are one sport.
    { assume: [add("new", theirs, "sat", 60)] },
    { assume: [add("new", theirs, "thu", 60), add("too", mine, "thu", 60)] },
  ];
  for (const parts of proposals) {
    const { proposal } = propose("", accepted(), parts);
    compare(request, proposal, () => `${title} ${JSON.stringify(parts)}`);
  }
}

/** One session type in the plan and another one in the logged sessions. */
function compareTypes(mine: SessionType, theirs: SessionType, title: string): void {
  const request = week({
    today: "wed",
    plan: [
      session("long-run", run, "sat", 60, "key"),
      { ...session("next", run, "sun", 60, "optional"), sessionType: mine },
    ],
    past: [
      { type: "long run", sport: run, tier: "key", ratings: legs(9) },
      { type: theirs, sport: run, tier: "supporting", ratings: legs(9) },
    ],
    note: "About this week",
  });
  compare(request, propose("", accepted()).proposal, () => title);
  const added = add("new", run, "thu", 60, { fromLogs: ["sessionType"] });
  if (added.kind !== "add-session") return;
  const assume = [{ ...added, session: { ...added.session, sessionType: mine } }];
  compare(request, propose("", accepted(), { assume }).proposal, () => `${title}, added`);
}

/** Two sessions with IDs that look alike, in every place where an ID can stand. */
function compareIds(mine: string, theirs: string, title: string): void {
  const [one, other] = [mine, theirs].map((id) => id as PlannedSessionId);
  if (one === undefined || other === undefined) return;
  const withId = (id: string) => {
    const added = add("new", gym, "thu", 60);
    if (added.kind !== "add-session") return added;
    return { ...added, session: { ...added.session, id: id as PlannedSessionId } };
  };
  const first = session("one", run, "sat 09:00", 60, "key", "fixed");
  const second = session("one", run, "sun", 60, "optional");
  const base = {
    today: "wed",
    past: [{ type: "one", sport: run, tier: "key", ratings: legs(9) }],
    note: "About this week",
  } as const;
  const both = week({
    ...base,
    plan: [
      { ...first, id: one },
      { ...second, id: other },
    ],
  });
  const alone = week({
    ...base,
    plan: [{ ...second, id: one }],
    logged: [done(mine, { on: "tue", legs: 3 })],
  });
  const proposals: Parameters<typeof propose>[2][] = [
    {},
    ...[[one], [other], [one, other], [other, one], [one, one]].map((sessionIds) => {
      return { because: [{ rule: "P2" as const, sessionIds, why: "Invented." }] };
    }),
    { edits: [drop(mine)] },
    { edits: [drop(theirs)] },
    { edits: [move(theirs, "thu"), drop(mine)] },
    { edits: [substitute(mine, "thu")], assume: [cannotAttend(mine)] },
    { edits: [substitute(mine, "thu")], assume: [cannotAttend(theirs)] },
    { assume: [giveUp(mine)] },
    { assume: [giveUp(theirs)] },
    { assume: [giveUp(mine), put(theirs, "sat 09:00")] },
    { assume: [put(mine, "sun 10:00"), giveUp(theirs)] },
    { assume: [skip(mine)] },
    { assume: [skip(theirs)] },
    { assume: [withId(theirs)] },
    { assume: [withId(mine), withId(theirs)] },
  ];
  for (const parts of proposals) {
    const said = () => `${title} ${JSON.stringify(parts)}`;
    const { proposal } = propose("", accepted(), parts);
    compare({ ...both, requestedOn: first.date }, proposal, () => `${said()}, today`);
    compare(both, proposal, said);
    compare(alone, proposal, () => `${said()}, alone`);
  }
}

/** Compares two texts in every place where the engine compares labels or IDs. */
export function comparePair(mine: string, theirs: string): void {
  const title = `${JSON.stringify(mine)} and ${JSON.stringify(theirs)}`;
  if (isSportName(mine) && isSportName(theirs)) compareSports(named(mine), named(theirs), title);
  if (isSessionType(mine) && isSessionType(theirs)) compareTypes(mine, theirs, title);
  if (mine !== theirs && isPlannedSessionId(mine) && isPlannedSessionId(theirs)) {
    compareIds(mine, theirs, title);
  }
}
