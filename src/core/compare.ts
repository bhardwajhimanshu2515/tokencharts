import { summarize, toDate, type UsageSummary } from "./aggregate";
import type { PricingTable, UsageRecord } from "./types";

/** The period of the same length that ends where `[start, end)` begins. */
export function previousRange(start: Date | string | number, end: Date | string | number): { start: Date; end: Date } {
  const s = toDate(start).getTime();
  const e = toDate(end).getTime();
  return { start: new Date(s - (e - s)), end: new Date(s) };
}

/** Copy of the records moved in time by `offsetMs` (e.g. to overlay last month on this month). */
export function shiftRecords(records: UsageRecord[], offsetMs: number): UsageRecord[] {
  return records.map((r) => ({ ...r, timestamp: toDate(r.timestamp).getTime() + offsetMs }));
}

export type CompareMetric = Exclude<keyof UsageSummary, "usage">;

export interface PeriodComparison {
  current: UsageSummary;
  previous: UsageSummary;
  /** Relative change per metric ((current − previous) / previous); undefined when previous is 0. */
  change: Record<CompareMetric, number | undefined>;
}

/** Summaries of two periods side by side, with the relative change of every metric. */
export function comparePeriods(current: UsageRecord[], previous: UsageRecord[], pricing?: PricingTable): PeriodComparison {
  const cur = summarize(current, pricing);
  const prev = summarize(previous, pricing);
  const change = {} as PeriodComparison["change"];
  for (const k of Object.keys(cur) as Array<keyof UsageSummary>) {
    if (k === "usage") continue;
    const a = cur[k] as number;
    const b = prev[k] as number;
    change[k] = Number.isFinite(a) && Number.isFinite(b) && b !== 0 ? (a - b) / Math.abs(b) : undefined;
  }
  return { current: cur, previous: prev, change };
}
