import { recordCost } from "./cost";
import { addUsage, emptyUsage, totalTokens } from "./normalize";
import type { PricingTable, TokenUsage, UsageRecord } from "./types";

export type Granularity = "minute" | "hour" | "day" | "week" | "month";

export function toDate(ts: Date | string | number): Date {
  return ts instanceof Date ? ts : new Date(ts);
}

/** Start of the UTC bucket that contains `d`. Weeks start on Monday. */
export function bucketStart(d: Date, g: Granularity): Date {
  const t = new Date(d.getTime());
  switch (g) {
    case "minute":
      t.setUTCSeconds(0, 0);
      break;
    case "hour":
      t.setUTCMinutes(0, 0, 0);
      break;
    case "day":
      t.setUTCHours(0, 0, 0, 0);
      break;
    case "week": {
      t.setUTCHours(0, 0, 0, 0);
      const dow = (t.getUTCDay() + 6) % 7;
      t.setUTCDate(t.getUTCDate() - dow);
      break;
    }
    case "month":
      t.setUTCHours(0, 0, 0, 0);
      t.setUTCDate(1);
      break;
  }
  return t;
}

export function nextBucket(d: Date, g: Granularity): Date {
  const t = new Date(d.getTime());
  if (g === "minute") t.setUTCMinutes(t.getUTCMinutes() + 1);
  else if (g === "hour") t.setUTCHours(t.getUTCHours() + 1);
  else if (g === "day") t.setUTCDate(t.getUTCDate() + 1);
  else if (g === "week") t.setUTCDate(t.getUTCDate() + 7);
  else t.setUTCMonth(t.getUTCMonth() + 1);
  return t;
}

export interface Aggregate {
  usage: TokenUsage;
  cost: number;
  requests: number;
  latencies: number[];
  ttfts: number[];
}

const emptyAggregate = (): Aggregate => ({ usage: emptyUsage(), cost: 0, requests: 0, latencies: [], ttfts: [] });

function addRecord(a: Aggregate, r: UsageRecord, pricing?: PricingTable): void {
  a.usage = addUsage(a.usage, r.usage);
  a.cost += recordCost(r, pricing);
  a.requests += r.requests ?? 1;
  if (typeof r.latencyMs === "number") a.latencies.push(r.latencyMs);
  if (typeof r.ttftMs === "number") a.ttfts.push(r.ttftMs);
}

export interface TimeBucket extends Aggregate {
  start: Date;
}

export interface BucketOptions {
  granularity?: Granularity;
  pricing?: PricingTable;
  /** Fill empty buckets between the first and last record (default true). */
  fill?: boolean;
  /** Force the range start / end (inclusive buckets). */
  start?: Date | string | number;
  end?: Date | string | number;
}

/** Sum records into consecutive UTC time buckets. */
export function bucketByTime(records: UsageRecord[], opts: BucketOptions = {}): TimeBucket[] {
  const { granularity = "day", pricing, fill = true } = opts;
  const map = new Map<number, TimeBucket>();
  for (const r of records) {
    const s = bucketStart(toDate(r.timestamp), granularity);
    let b = map.get(s.getTime());
    if (!b) {
      b = { start: s, ...emptyAggregate() };
      map.set(s.getTime(), b);
    }
    addRecord(b, r, pricing);
  }
  const keys = [...map.keys()].sort((a, b) => a - b);
  if (!fill && opts.start == null && opts.end == null) return keys.map((k) => map.get(k)!);
  const first = opts.start != null ? bucketStart(toDate(opts.start), granularity) : keys.length ? new Date(keys[0]!) : undefined;
  const last = opts.end != null ? bucketStart(toDate(opts.end), granularity) : keys.length ? new Date(keys[keys.length - 1]!) : undefined;
  if (!first || !last) return [];
  const out: TimeBucket[] = [];
  for (let t = first; t.getTime() <= last.getTime(); t = nextBucket(t, granularity)) {
    out.push(map.get(t.getTime()) ?? { start: t, ...emptyAggregate() });
    if (out.length > 10_000) break; // guard against a runaway range
  }
  return out;
}

export interface Group extends Aggregate {
  key: string;
}

export type GroupKey = "model" | `tag:${string}` | ((r: UsageRecord) => string);

export function keyOf(r: UsageRecord, by: GroupKey): string {
  if (typeof by === "function") return by(r);
  if (by === "model") return r.model;
  return r.tags?.[by.slice(4)] ?? "(none)";
}

/** Sum records per group, sorted by cost (then tokens) descending. */
export function groupBy(records: UsageRecord[], by: GroupKey = "model", pricing?: PricingTable): Group[] {
  const map = new Map<string, Group>();
  for (const r of records) {
    const k = keyOf(r, by);
    let g = map.get(k);
    if (!g) {
      g = { key: k, ...emptyAggregate() };
      map.set(k, g);
    }
    addRecord(g, r, pricing);
  }
  return [...map.values()].sort((a, b) => b.cost - a.cost || totalTokens(b.usage) - totalTokens(a.usage));
}

/**
 * Keep the top `limit - 1` groups and fold the rest into one "Other" group, so a
 * chart never needs more colours than the palette has.
 */
export function topGroups(groups: Group[], limit = 8, otherLabel = "Other"): Group[] {
  if (groups.length <= limit) return groups;
  const keep = groups.slice(0, limit - 1);
  const rest = groups.slice(limit - 1);
  const other: Group = { key: otherLabel, ...emptyAggregate() };
  for (const g of rest) {
    other.usage = addUsage(other.usage, g.usage);
    other.cost += g.cost;
    other.requests += g.requests;
    other.latencies.push(...g.latencies);
    other.ttfts.push(...g.ttfts);
  }
  return [...keep, other];
}

/** Linear-interpolated percentile (p in 0–100). Returns NaN for an empty list. */
export function percentile(values: number[], p: number): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const idx = (Math.min(100, Math.max(0, p)) / 100) * (s.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return s[lo]! + (s[hi]! - s[lo]!) * (idx - lo);
}

export function mean(values: number[]): number {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : NaN;
}

export interface UsageSummary {
  cost: number;
  tokens: number;
  usage: TokenUsage;
  requests: number;
  avgCostPerRequest: number;
  avgTokensPerRequest: number;
  /** Blended price per 1M tokens. */
  costPerMillion: number;
  cacheHitRate: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
}

export function summarize(records: UsageRecord[], pricing?: PricingTable): UsageSummary {
  const a = emptyAggregate();
  for (const r of records) addRecord(a, r, pricing);
  const tokens = totalTokens(a.usage);
  const inputAll = a.usage.input + a.usage.cachedInput + a.usage.cacheWrite;
  return {
    cost: a.cost,
    tokens,
    usage: a.usage,
    requests: a.requests,
    avgCostPerRequest: a.requests ? a.cost / a.requests : 0,
    avgTokensPerRequest: a.requests ? tokens / a.requests : 0,
    costPerMillion: tokens ? (a.cost / tokens) * 1e6 : 0,
    cacheHitRate: inputAll ? a.usage.cachedInput / inputAll : 0,
    p50LatencyMs: percentile(a.latencies, 50),
    p95LatencyMs: percentile(a.latencies, 95),
  };
}

export interface SpendProjection {
  spent: number;
  projected: number;
  /** Fraction of the period that has elapsed, 0–1. */
  elapsed: number;
  dailyRate: number;
}

/**
 * Straight-line forecast of end-of-period spend from spend so far.
 */
export function projectSpend(
  spent: number,
  periodStart: Date | string | number,
  periodEnd: Date | string | number,
  now: Date | string | number = Date.now(),
): SpendProjection {
  const s = toDate(periodStart).getTime();
  const e = toDate(periodEnd).getTime();
  const t = Math.min(Math.max(toDate(now).getTime(), s), e);
  const elapsed = e > s ? (t - s) / (e - s) : 1;
  const days = (t - s) / 86_400_000;
  return {
    spent,
    projected: elapsed > 0 ? spent / elapsed : spent,
    elapsed,
    dailyRate: days > 0 ? spent / days : 0,
  };
}

/** Value-sized histogram bins. */
export interface Bin {
  x0: number;
  x1: number;
  count: number;
}

export function histogram(values: number[], binCount = 20, opts: { log?: boolean } = {}): Bin[] {
  const vals = values.filter((v) => Number.isFinite(v) && (!opts.log || v > 0));
  if (!vals.length) return [];
  const tf = opts.log ? Math.log10 : (v: number) => v;
  const inv = opts.log ? (v: number) => 10 ** v : (v: number) => v;
  let lo = Math.min(...vals.map(tf));
  let hi = Math.max(...vals.map(tf));
  if (lo === hi) {
    lo -= 0.5;
    hi += 0.5;
  }
  const w = (hi - lo) / binCount;
  const bins: Bin[] = Array.from({ length: binCount }, (_, i) => ({ x0: inv(lo + i * w), x1: inv(lo + (i + 1) * w), count: 0 }));
  for (const v of vals) {
    const i = Math.min(binCount - 1, Math.floor((tf(v) - lo) / w));
    bins[i]!.count++;
  }
  return bins;
}

/** Records with `start <= timestamp < end` (either bound optional). */
export function filterRange(
  records: UsageRecord[],
  range: { start?: Date | string | number; end?: Date | string | number },
): UsageRecord[] {
  const s = range.start != null ? toDate(range.start).getTime() : -Infinity;
  const e = range.end != null ? toDate(range.end).getTime() : Infinity;
  return records.filter((r) => {
    const t = toDate(r.timestamp).getTime();
    return t >= s && t < e;
  });
}
