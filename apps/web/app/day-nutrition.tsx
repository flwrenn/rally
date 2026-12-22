import { nutritionOf } from "../lib/nutrition";
import type { ListedTotal } from "../lib/week-record";
import { dayName } from "./labels";

const whole = new Intl.NumberFormat("en-GB");

/**
 * Rounds a total's exact decimal text to one place, half up. The digits are
 * kept as a BigInt: as a double, 212.44999999999999999 becomes 212.45 and shows
 * as 212.5, and Intl reads a decimal string of 310 digits as infinity.
 */
function amount(value: string): string {
  const [units = "0", fraction = ""] = value.split(".");
  const tenths = BigInt(units + (fraction[0] ?? "0")) + ((fraction[1] ?? "0") >= "5" ? 1n : 0n);
  const tenth = tenths % 10n;
  return whole.format(tenths / 10n) + (tenth === 0n ? "" : `.${tenth}`);
}

type NutritionProps = {
  day: string;
  totals: readonly ListedTotal[];
  /** A day after today, which cannot have been logged yet. */
  upcoming: boolean;
};

export function DayNutrition({ day, totals, upcoming }: NutritionProps) {
  const nutrition = nutritionOf(totals, day);
  if (nutrition.kind === "none") {
    return upcoming ? null : <p className="nutrition">No nutrition totals</p>;
  }
  return (
    <dl className="nutrition">
      {nutrition.items.map(({ label, total }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{total === undefined ? "no total" : `${amount(total.value)} ${total.unit}`}</dd>
        </div>
      ))}
    </dl>
  );
}

type WeekProps = { days: readonly string[]; today: string; totals: readonly ListedTotal[] };

/** The totals of each day, below its column. A day after today shows only when it has some. */
export function WeekNutrition({ days, today, totals }: WeekProps) {
  return (
    <ul className="week-nutrition">
      {days.map((day, index) =>
        day > today && nutritionOf(totals, day).kind === "none" ? null : (
          <li key={day} style={{ gridColumn: index + 1 }}>
            <p>{dayName(day)}</p>
            <DayNutrition day={day} totals={totals} upcoming={false} />
          </li>
        ),
      )}
    </ul>
  );
}
