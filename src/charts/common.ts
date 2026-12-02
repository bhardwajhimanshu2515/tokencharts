import type { Granularity } from "../core/aggregate";
import type { PricingTable, UsageRecord } from "../core/types";
import { formatDate } from "../core/format";

export interface DataProps {
  /** Usage records — one per LLM call, or pre-aggregated buckets. */
  data: UsageRecord[];
  /** Prices per 1M tokens, keyed by model id (prefix match, `"*"` fallback). Not needed if records carry `cost`. */
  pricing?: PricingTable;
}

export interface TimeProps {
  /** Bucket size. Defaults to `"day"`. All bucketing is in UTC. */
  granularity?: Granularity;
  /** Force the visible range (fills empty buckets). */
  start?: Date | string | number;
  end?: Date | string | number;
  /** Custom x label. */
  formatTime?: (d: Date) => string;
}

export interface CurrencyProps {
  /** ISO currency code for cost labels. Default `"USD"`. */
  currency?: string;
  locale?: string;
}

export function timeLabel(d: Date, g: Granularity = "day"): string {
  if (g === "minute") return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
  if (g === "hour") return `${formatDate(d, "day")} ${formatDate(d, "hour")}`;
  return formatDate(d, g === "month" ? "month" : "day");
}

/** Short label for the x-axis: hours drop the date. */
export function axisTimeLabel(d: Date, g: Granularity = "day"): string {
  if (g === "hour") return formatDate(d, "hour");
  return timeLabel(d, g);
}
