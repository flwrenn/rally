import { isCalendarDate } from "@rally/engine";

export function localDay(now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

// After choosing the local day, use calendar arithmetic independent of daylight saving.
export function weekOf(selected?: string) {
  const today = localDay(new Date());
  const date = selected ?? today;
  const monday = new Date(date);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  function offset(days: number) {
    const day = new Date(monday);
    day.setUTCDate(day.getUTCDate() + days);
    return day.toISOString().slice(0, 10);
  }
  const days = Array.from({ length: 7 }, (_, index) => offset(index)).filter(isCalendarDate);
  return {
    date,
    today,
    days,
    from: offset(0),
    to: days.at(-1) ?? date,
    previous: offset(-7),
    next: offset(7),
  };
}
