import {
  type ListedLog,
  type ListedPlan,
  logOn,
  onOtherPlan,
  type WeekRecord,
} from "../lib/week-record";
import { dayName } from "./labels";

/** What to say when the week shows another log on the plan than the one that was put there. */
const ANOTHER_LOG = "Another log is on the plan now.";
/** A week does not say whether what left it was deleted or moved. */
const LOG_LEFT = "The log is not in this week any more.";
const PLAN_LEFT = "The planned session is not in this week any more.";

/**
 * What the ground says once `to` was put on the plan in the place of `from`. The week that was
 * read back has the last word.
 */
export function movedWords(
  plan: ListedPlan,
  to: ListedLog,
  from: ListedLog,
  after?: WeekRecord,
): string {
  const held = after && logOn(plan.id, after.logged);
  if (held !== undefined && held.id !== to.id) return ANOTHER_LOG;
  const now = (log: ListedLog) => (after ? after.logged.find(({ id }) => id === log.id) : log);
  const about = (log: ListedLog) => `${log.minutes} min on ${dayName(log.date)}`;
  const [moved, first] = [now(to), now(from)];
  const words: string[] = [];
  if (moved === undefined) words.push(LOG_LEFT);
  else if (moved.plannedSessionId === plan.id) words.push(`${about(moved)} is on the plan.`);
  else words.push(`${about(moved)} is not on the plan any more.`);
  // Another client can have put the first one on another plan meanwhile.
  if (first && !(after && onOtherPlan(first, plan, after.logged))) {
    words.push(`${about(first)} is unplanned.`);
  }
  if (after && !after.planned.some(({ id }) => id === plan.id)) words.push(PLAN_LEFT);
  return words.join(" ");
}
