import { useId } from "react";
import { Icon } from "./icons";

const STEP = 5;

type FieldProps = { value: string; onChange: (value: string) => void };

export function MinutesField({ value, onChange }: FieldProps) {
  const id = useId();
  const change = (by: number) => onChange(`${Math.max(1, (Number(value) || 0) + by)}`);
  return (
    <div className="minutes">
      <label htmlFor={id}>Minutes</label>
      <div>
        <button type="button" aria-label={`${STEP} minutes less`} onClick={() => change(-STEP)}>
          <Icon name="less" />
        </button>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          name="minutes"
          required
          min="1"
          step="1"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <button type="button" aria-label={`${STEP} minutes more`} onClick={() => change(STEP)}>
          <Icon name="more" />
        </button>
      </div>
    </div>
  );
}
