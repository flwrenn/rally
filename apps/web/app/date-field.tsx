import { useEffect, useRef, useState } from "react";

type FieldProps = { value: string; onChange: (value: string) => void };

/**
 * The input keeps its own value, because Firefox empties the whole date when React sets one while a
 * part of it is blank. A date chosen elsewhere, such as a click on a day, is written into it.
 */
export function DateField({ value, onChange }: FieldProps) {
  const input = useRef<HTMLInputElement>(null);
  const [first] = useState(value);
  useEffect(() => {
    if (input.current && input.current.value !== value) input.current.value = value;
  }, [value]);
  return (
    <label className="when">
      Date
      <input
        ref={input}
        type="date"
        name="date"
        required
        min="0001-01-01"
        max="9999-12-31"
        defaultValue={first}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}
