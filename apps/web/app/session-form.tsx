import { SPORTS, TIERS } from "@rally/engine";
import type { NewSession } from "../lib/ground";
import { sports, tiers } from "./labels";
import { MinutesField } from "./minutes-field";
import { useSubmit } from "./use-submit";

type FormProps = {
  draft: NewSession;
  saving: boolean;
  onDraft: (draft: NewSession) => void;
  /** Adds the session. Answers what to show when it was not saved. */
  onAdd: (form: FormData) => Promise<string | undefined>;
};

export function SessionForm({ draft, saving, onDraft, onAdd }: FormProps) {
  const { notice, submit } = useSubmit(onAdd);
  const enter = (field: keyof NewSession) => (value: string) =>
    onDraft({ ...draft, [field]: value });

  return (
    <form className="new-session" onSubmit={submit}>
      <fieldset disabled={saving}>
        <Choices
          legend="Sport"
          name="sport"
          options={SPORTS.map((sport) => [sport, sports[sport]])}
          chosen={draft.sport}
          onChoose={enter("sport")}
        />
        {draft.sport === "other" && (
          <label className="sport-name">
            Sport name
            <input
              name="sportName"
              required
              value={draft.sportName}
              onChange={(event) => enter("sportName")(event.target.value)}
            />
          </label>
        )}
        <label className="session-type">
          Session type
          <input
            name="sessionType"
            required
            value={draft.sessionType}
            onChange={(event) => enter("sessionType")(event.target.value)}
          />
        </label>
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
        <Choices
          legend="Tier"
          name="tier"
          options={TIERS.map((tier) => [tier, tiers[tier]])}
          chosen={draft.tier}
          onChoose={enter("tier")}
        />
        <button type="submit">Add session</button>
      </fieldset>
      <p role="status">{notice}</p>
    </form>
  );
}

type ChoicesProps = {
  legend: string;
  name: string;
  options: readonly (readonly [value: string, label: string])[];
  chosen: string;
  onChoose: (value: string) => void;
};

function Choices({ legend, name, options, chosen, onChoose }: ChoicesProps) {
  return (
    <fieldset className={`choices ${name}`}>
      <legend>{legend}</legend>
      <div>
        {options.map(([value, label]) => (
          <label key={value}>
            <input
              type="radio"
              name={name}
              value={value}
              required
              checked={chosen === value}
              onChange={() => onChoose(value)}
            />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
