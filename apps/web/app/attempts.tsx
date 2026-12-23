import type { ListedLog } from "../lib/week-record";
import { dayName } from "./labels";
import { useEarlyTap } from "./use-early-tap";

type AttemptsProps = {
  /** The logs that can carry out the plan, `held` among them. */
  logs: readonly ListedLog[];
  /** The log on the plan. */
  held: ListedLog;
  saving: boolean;
  onMove: (log: ListedLog) => void;
};

/**
 * The logs of one plan. The filled one is on the plan, and a click on another moves the link (D43).
 * It is the one control that changes the record with a single tap, so an early one does nothing.
 */
export function Attempts({ logs, held, saving, onMove }: AttemptsProps) {
  const isEarly = useEarlyTap(saving);
  return (
    <fieldset className="attempts">
      <legend>Log on the plan</legend>
      <div>
        {logs.map((log) => (
          // Not `disabled` during a save, which would drop the focus.
          <button
            key={log.id}
            type="button"
            aria-pressed={log === held}
            aria-disabled={saving}
            // An early press would still give the focus to a log that nobody chose.
            onMouseDown={(event) => isEarly(event) && event.preventDefault()}
            onClick={(event) => !saving && log !== held && !isEarly(event) && onMove(log)}
          >
            <b>
              {log.minutes} min, effort {log.effort}
            </b>
            <span>
              {dayName(log.date)}, {log === held ? "on the plan" : "unplanned"}
            </span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}
