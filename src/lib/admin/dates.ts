import { startOfDay, endOfDay, subDays, startOfYear, format } from "date-fns";

export type RangeKey = "today" | "7d" | "30d" | "90d" | "year" | "custom";
export interface DateRange { key: RangeKey; from: Date; to: Date }
export const RANGE_LABEL: Record<RangeKey, string> = {
  today: "Today", "7d": "Last 7 days", "30d": "Last 30 days", "90d": "Last 90 days", year: "This year", custom: "Custom range",
};

export function presetRange(key: Exclude<RangeKey, "custom">): DateRange {
  const now = new Date();
  const to = endOfDay(now);
  const from = key === "today" ? startOfDay(now) : key === "year" ? startOfYear(now)
    : startOfDay(subDays(now, { "7d": 6, "30d": 29, "90d": 89 }[key]));
  return { key, from, to };
}
export const customRange = (from: string, to: string): DateRange => ({
  key: "custom", from: startOfDay(new Date(`${from}T00:00:00`)), to: endOfDay(new Date(`${to}T00:00:00`)),
});
export const isoDay = (d: Date) => format(d, "yyyy-MM-dd");
