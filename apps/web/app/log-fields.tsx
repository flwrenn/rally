import { useState } from "react";
import type { AREAS } from "../lib/log-entry";

const EFFORTS = Array.from({ length: 11 }, (_, effort) => `${effort}`);

type EffortProps = { value: string; onChange: (value: string) => void };

export function EffortField({ value, onChange }: EffortProps) {
  return (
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
              checked={value === effort}
              onChange={() => onChange(effort)}
            />
            <span>{effort}</span>
            <i className={value !== "" && Number(effort) <= Number(value) ? "on" : undefined} />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

type Area = (typeof AREAS)[number];

// The wording of D45. Every sport gets the same three questions.
const questions = [
  ["breathing", "How hard were you breathing?"],
  ["legs", "How hard did your legs work?"],
  ["upperBody", "How hard did your upper body work?"],
] as const;

type AreaProps = {
  ratings: Readonly<Record<Area, string>>;
  onChange: (area: Area, value: string) => void;
};

export function AreaFields({ ratings, onChange }: AreaProps) {
  // Read once, so that clearing the last rating does not close the panel under the user.
  const [rated] = useState(() => questions.some(([area]) => ratings[area] !== ""));
  // A browser cannot point at an invalid answer inside a closed panel, so the panel opens.
  return (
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
            value={ratings[area]}
            onChange={(event) => onChange(area, event.target.value)}
          />
        </label>
      ))}
    </details>
  );
}

export function SaveLog({ minutes, effort }: { minutes: string; effort: string }) {
  return (
    <button type="submit">
      Save log{" "}
      <small>
        {minutes || "–"} min, effort {effort || "blank"}
      </small>
    </button>
  );
}
