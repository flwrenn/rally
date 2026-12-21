import { createContext, type SubmitEvent, use, useRef, useState } from "react";
import type { ListedPlan } from "../lib/week-record";

/** Logs the session that carried out `plan`. Answers what to show when it was not saved. */
export type LogSession = (plan: ListedPlan, form: FormData) => Promise<string | undefined>;

export const LogSessionContext = createContext<LogSession>(
  async () => "The session was not logged.",
);

// The wording of D45. Every sport gets the same three questions.
const questions = [
  ["breathing", "How hard were you breathing?"],
  ["legs", "How hard did your legs work?"],
  ["upperBody", "How hard did your upper body work?"],
] as const;

type CardProps = {
  plan: ListedPlan;
  /** The plan's day and sport, as the week shows them. */
  plannedDay: string;
  sport: string;
  saving: boolean;
};

export function LoggingCard({ plan, plannedDay, sport, saving }: CardProps) {
  const logSession = use(LogSessionContext);
  const [notice, setNotice] = useState<string>();
  // A second submit can arrive before the disabled fieldset is rendered.
  const sending = useRef(false);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    sending.current = true;
    try {
      setNotice(await logSession(plan, new FormData(event.currentTarget)));
    } finally {
      sending.current = false;
    }
  }

  return (
    <details className="log">
      <summary>Log session</summary>
      <form onSubmit={submit}>
        <dl className="facts">
          <div>
            <dt>Sport</dt>
            <dd>{sport}</dd>
          </div>
          <div>
            <dt>Session type</dt>
            <dd>{plan.sessionType}</dd>
          </div>
          <div>
            <dt>Plan</dt>
            <dd>
              Linked, {plannedDay}, {plan.minutes} min planned
            </dd>
          </div>
        </dl>
        <fieldset disabled={saving}>
          <div className="pair">
            <label>
              Minutes
              <input
                type="number"
                inputMode="numeric"
                name="minutes"
                required
                min="1"
                step="1"
                defaultValue={plan.minutes}
              />
            </label>
            <label>
              Effort, 0 to 10
              <input
                type="number"
                inputMode="numeric"
                name="effort"
                required
                min="0"
                max="10"
                step="1"
              />
            </label>
          </div>
          <label>
            Date
            <input
              type="date"
              name="date"
              required
              min="0001-01-01"
              max="9999-12-31"
              defaultValue={plan.date}
            />
          </label>
          {/* A browser cannot point at an invalid answer inside a closed panel, so the panel opens. */}
          <details
            onInvalidCapture={(event) => {
              event.currentTarget.open = true;
            }}
          >
            <summary>Body-area ratings, optional, 0 to 10</summary>
            {questions.map(([area, question]) => (
              <label key={area}>
                {question}
                <input type="number" inputMode="numeric" name={area} min="0" max="10" step="1" />
              </label>
            ))}
          </details>
          <button type="submit">Save log</button>
        </fieldset>
        <p role="status">{notice}</p>
      </form>
    </details>
  );
}
