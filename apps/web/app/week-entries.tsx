import { TIERS } from "@rally/engine";
import { Fragment } from "react";
import type { ListedLog, ListedPlan, WeekEntry } from "../lib/week-record";
import { LoggingCard, type LogSession } from "./logging-card";
import { sports, tiers } from "./session-form";

const weekday = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

type EntriesProps = {
  day: string;
  entries: readonly WeekEntry[];
  saving: boolean;
  /** The result of the last change to one planned session, shown beside it. */
  notice: { id: ListedPlan["id"]; text: string } | undefined;
  onTierChange: (plan: ListedPlan, tier: string) => void;
  onLog: LogSession;
};

/** The id of an entry in the list, which its layer in the week links to. */
export function anchorOf(entry: WeekEntry) {
  return entry.kind === "plan" ? `plan-${entry.plan.id}` : `log-${entry.log.id}`;
}

export function sportOf(session: ListedPlan | ListedLog) {
  return session.sportName ?? sports[session.sport];
}

function done(log: ListedLog) {
  return `${log.minutes} min, effort ${log.effort}`;
}

export function DayEntries({ day, entries, saving, notice, onTierChange, onLog }: EntriesProps) {
  if (entries.length === 0) return <span className="empty">No sessions</span>;
  return entries.map((entry) => {
    if (entry.kind !== "plan") {
      const { log } = entry;
      return (
        <div key={log.id} id={anchorOf(entry)} className="session">
          <div>
            <strong>{log.sessionType}</strong>
            <span>
              {sportOf(log)}, {done(log)}
            </span>
            <span className="outcome">
              {entry.kind === "unplanned" ? "Unplanned" : "Logged for a plan not shown this week"}
            </span>
          </div>
        </div>
      );
    }
    const { plan, log } = entry;
    return (
      <Fragment key={plan.id}>
        <div className="session">
          {/* Plans can share a sport, type and day, so each tier is described by its own plan. */}
          <div id={anchorOf(entry)}>
            <strong>{plan.sessionType}</strong>
            <span>
              {sportOf(plan)}, {plan.minutes} min planned
            </span>
            <span className="outcome">
              {log === undefined
                ? "No log this week"
                : `Logged: ${done(log)}${log.date === day ? "" : `, on ${weekday.format(new Date(log.date))}`}`}
            </span>
            <p role="status">{notice?.id === plan.id && notice.text}</p>
          </div>
          <select
            aria-label={`Tier for ${plan.sessionType} on ${day}`}
            aria-describedby={`plan-${plan.id}`}
            value={plan.tier}
            disabled={saving}
            onChange={(event) => onTierChange(plan, event.target.value)}
          >
            {TIERS.map((tier) => (
              <option value={tier} key={tier}>
                {tiers[tier]}
              </option>
            ))}
          </select>
        </div>
        {log === undefined && (
          <LoggingCard
            plan={plan}
            plannedDay={weekday.format(new Date(plan.date))}
            sport={sportOf(plan)}
            saving={saving}
            onLog={onLog}
          />
        )}
      </Fragment>
    );
  });
}
