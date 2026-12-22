import type { ListedLog, ListedPlan } from "../lib/week-record";

export const sports = {
  "trail-running": "Trail running",
  gym: "Gym",
  bouldering: "Bouldering",
  other: "Other",
};
export const tiers = { key: "Key", supporting: "Supporting", optional: "Optional" };

export function sportOf(session: ListedPlan | ListedLog) {
  return session.sportName ?? sports[session.sport];
}

const short = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  timeZone: "UTC",
});
const withMonth = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/** A day of the week on screen, such as Wed 23. */
export const dayName = (day: string) => short.format(new Date(day));
/** A day that can be in another month, such as Wed 23 Dec. */
export const dateName = (day: string) => withMonth.format(new Date(day));
