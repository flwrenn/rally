import { useState } from "react";
import type { LogDraft } from "../lib/ground";
import type { ListedPlan } from "../lib/week-record";
import { MinutesField } from "./minutes-field";
import { useSubmit } from "./use-submit";

/** Logs the session that carried out `plan`. Answers what to show when it was not saved. */
export type LogSession = (plan: ListedPlan, form: FormData) => Promise<string | undefined>;

// The wording of D45. Every sport gets the same three questions.
const questions = [
  ["breathing", "How hard were you breathing?"],
  ["legs", "How hard did your legs work?"],
  ["upperBody", "How hard did your upper body work?"],
] as const;

const EFFORTS = Array.from({ length: 11 }, (_, effort) => `${effort}`);

type CardProps = {
  plan: ListedPlan;
  draft: LogDraft;
  saving: boolean;
  onDraft: (plan: ListedPlan, draft: LogDraft) => void;
  onLog: LogSession;
};

export function LoggingCard({ plan, draft, saving, onDraft, onLog }: CardProps) {
  const { notice, submit } = useSubmit((form) => onLog(plan, form));
  // Read once, so that clearing the last rating does not close the panel under the user.
  const [rated] = useState(() => questions.some(([area]) => draft[area] !== ""));
  const enter = (field: keyof LogDraft) => (value: string) =>
    onDraft(plan, { ...draft, [field]: value });

  return (
    <form className="log" onSubmit={submit}>
      <fieldset disabled={saving}>
        <MinutesField value={draft.minutes} onChange={enter("minutes")} />
        <label className="when">
          Date
          <input
            type="date"
            name="date"
            required
            min="0001-01-01"
            max="9999-12-31"
            value={draft.date}
            onChange={(event) => enter("date")(event.target.value)}
          />
        </label>
        <fieldset className="effort">
          <legend>Effort, 0 to 10</legend>
          <div>
            {EFFORTS.map((effort) => (
              <label key={effort}>
                <input
                  type="radio"
                  name="effort"
                  value={effort}
                  required
                  checked={draft.effort === effort}
                  onChange={() => enter("effort")(effort)}
                />
                <span>{effort}</span>
                <i
                  className={
                    draft.effort !== "" && Number(effort) <= Number(draft.effort) ? "on" : undefined
                  }
                />
              </label>
            ))}
          </div>
        </fieldset>
        {/* A browser cannot point at an invalid answer inside a closed panel, so the panel opens. */}
        <details
          className="areas"
          open={rated}
          onInvalidCapture={(event) => {
            event.currentTarget.open = true;
          }}
        >
          <summary>Body-area ratings, optional, 0 to 10</summary>
          {questions.map(([area, question]) => (
            <label key={area}>
              {question}
              <input
                type="number"
                inputMode="numeric"
                name={area}
                min="0"
                max="10"
                step="1"
                value={draft[area]}
                onChange={(event) => enter(area)(event.target.value)}
              />
            </label>
          ))}
        </details>
        <button type="submit">
          Save log{" "}
          <small>
            {draft.minutes || "–"} min, effort {draft.effort || "blank"}
          </small>
        </button>
      </fieldset>
      <p role="status">{notice}</p>
    </form>
  );
}
