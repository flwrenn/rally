import { useRef } from "react";
import type { ListedLog } from "../lib/week-record";
import { dayName } from "./labels";

/** Two taps closer than this are one double tap. */
const DOUBLE_TAP_MS = 500;

type AttemptsProps = {
  /** The logs that can carry out the plan, `held` among them. */
  logs: readonly ListedLog[];
  /** The log on the plan. */
  held: ListedLog;
  saving: boolean;
  onMove: (log: ListedLog) => void;
};

/** The logs of one plan. The filled one is on the plan, and a click on another moves the link (D43). */
export function Attempts({ logs, held, saving, onMove }: AttemptsProps) {
  const tapped = useRef(Number.NEGATIVE_INFINITY);
  // The words about a move can push the logs down, and then a second tap lands on the other one.
  function choose(log: ListedLog, at: number) {
    const twice = at - tapped.current < DOUBLE_TAP_MS;
    tapped.current = at;
    if (!saving && !twice && log !== held) onMove(log);
  }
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
            onClick={(event) => choose(log, event.timeStamp)}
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
