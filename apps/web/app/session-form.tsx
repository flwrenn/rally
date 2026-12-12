import { SPORTS, TIERS } from "@rally/engine";
import { type SubmitEvent, useState } from "react";

export const sports = {
  "trail-running": "Trail running",
  gym: "Gym",
  bouldering: "Bouldering",
  other: "Other",
};
export const tiers = { key: "Key", supporting: "Supporting", optional: "Optional" };

type FormProps = {
  date: string;
  saving: boolean;
  notice: string | undefined;
  onAdd: (data: FormData) => Promise<boolean>;
};

export function SessionForm({ date, saving, notice, onAdd }: FormProps) {
  const [other, setOther] = useState(false);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    if (await onAdd(new FormData(form))) {
      form.reset();
      setOther(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <h2>New session</h2>
      <fieldset disabled={saving}>
        <div className="pair">
          <label>
            Date
            <input
              key={date}
              type="date"
              name="date"
              required
              min="0001-01-01"
              max="9999-12-31"
              defaultValue={date}
            />
          </label>
          <label>
            Minutes
            <input type="number" inputMode="numeric" name="minutes" required min="1" step="1" />
          </label>
        </div>
        <label>
          Sport
          <select
            name="sport"
            defaultValue=""
            required
            onChange={(event) => setOther(event.target.value === "other")}
          >
            <option value="" disabled>
              Unselected
            </option>
            {SPORTS.map((sport) => (
              <option value={sport} key={sport}>
                {sports[sport]}
              </option>
            ))}
          </select>
        </label>
        {other && (
          <label>
            Sport name
            <input name="sportName" required />
          </label>
        )}
        <label>
          Session type
          <input name="sessionType" required />
        </label>
        <fieldset className="tiers">
          <legend>Tier</legend>
          {TIERS.map((tier) => (
            <label key={tier}>
              <input type="radio" name="tier" value={tier} required />
              {tiers[tier]}
            </label>
          ))}
        </fieldset>
        <button type="submit">Add session</button>
      </fieldset>
      <p role="status">{notice}</p>
    </form>
  );
}
