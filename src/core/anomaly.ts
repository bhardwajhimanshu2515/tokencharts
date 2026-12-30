import { bucketByTime, keyOf, toDate, bucketStart, type Granularity, type GroupKey } from "./aggregate";
import { recordCost } from "./cost";
import { totalTokens } from "./normalize";
import type { PricingTable, UsageRecord } from "./types";

export interface FindSpikesOptions {
  /** How many earlier points form the baseline. Default 7. */
  window?: number;
  /** Robust z-score (median / MAD) a point must reach. Default 3.5. */
  threshold?: number;
  /** A point must also be at least this many times the baseline median. Default 1.5. */
  minRatio?: number;
  /** Earlier points needed before anything can be flagged. Default 3. */
  minHistory?: number;
}

export interface SpikePoint {
  index: number;
  value: number;
  /** Baseline (median of the window before the point). */
  expected: number;
  /** value / expected (Infinity when the baseline is 0). */
  ratio: number;
  /** Robust z-score. */
  score: number;
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/**
 * Flag unusually high points in a series against a trailing baseline, using a
 * robust z-score (median and median absolute deviation) so earlier spikes don't
 * hide later ones. NaN values are ignored.
 */
export function findSpikes(values: number[], opts: FindSpikesOptions = {}): SpikePoint[] {
  const { window = 7, threshold = 3.5, minRatio = 1.5, minHistory = 3 } = opts;
  const out: SpikePoint[] = [];
  for (let i = 0; i < values.length; i++) {
    const v = values[i]!;
    if (!Number.isFinite(v) || v <= 0) continue;
    const hist = values.slice(Math.max(0, i - window), i).filter(Number.isFinite);
    if (hist.length < minHistory) continue;
    const m = median(hist);
    const mad = median(hist.map((h) => Math.abs(h - m))) * 1.4826;
    // floor the spread so a perfectly flat baseline doesn't flag tiny wiggles
    const spread = Math.max(mad, Math.abs(m) * 0.05, Number.EPSILON);
    const score = (v - m) / spread;
    const ratio = m > 0 ? v / m : Infinity;
    if (score >= threshold && ratio >= minRatio) out.push({ index: i, value: v, expected: m, ratio, score });
  }
  return out;
}

export type SpikeMetric = "cost" | "tokens" | "requests";

export interface DetectSpikesOptions extends FindSpikesOptions {
  granularity?: Granularity;
  metric?: SpikeMetric;
  pricing?: PricingTable;
  /** What to blame a spike on. Default `"model"`; also `"tag:team"` etc. */
  by?: GroupKey;
  start?: Date | string | number;
  end?: Date | string | number;
}

export interface Spike extends SpikePoint {
  start: Date;
  metric: SpikeMetric;
  /** The group whose growth explains most of the spike, if any. */
  driver?: { key: string; value: number; expected: number };
}

/**
 * Find time buckets where cost, tokens or requests jumped well above normal,
 * and name the model (or tag) that drove each jump.
 *
 * ```ts
 * detectSpikes(records, { pricing, granularity: "hour" })
 * // → [{ start, value: 41.2, expected: 12.9, ratio: 3.2, driver: { key: "gpt-4.1", … } }]
 * ```
 */
export function detectSpikes(records: UsageRecord[], opts: DetectSpikesOptions = {}): Spike[] {
  const { granularity = "day", metric = "cost", pricing, by = "model", start, end, ...find } = opts;
  const buckets = bucketByTime(records, { granularity, pricing, start, end });
  const val = (r: UsageRecord) => (metric === "cost" ? recordCost(r, pricing) : metric === "tokens" ? totalTokens(r.usage) : (r.requests ?? 1));
  const values = buckets.map((b) => (metric === "cost" ? b.cost : metric === "tokens" ? totalTokens(b.usage) : b.requests));
  const spikes = findSpikes(values, find);
  if (!spikes.length) return [];

  // per-bucket group totals, only needed to explain the spikes
  const idx = new Map(buckets.map((b, i) => [b.start.getTime(), i]));
  const perBucket: Array<Map<string, number>> = buckets.map(() => new Map());
  for (const r of records) {
    const i = idx.get(bucketStart(toDate(r.timestamp), granularity).getTime());
    if (i == null) continue;
    const k = keyOf(r, by);
    perBucket[i]!.set(k, (perBucket[i]!.get(k) ?? 0) + val(r));
  }
  const window = find.window ?? 7;
  return spikes.map((s) => {
    const hist = perBucket.slice(Math.max(0, s.index - window), s.index);
    let driver: Spike["driver"];
    let best = 0;
    for (const [k, v] of perBucket[s.index]!) {
      const expected = hist.reduce((a, m) => a + (m.get(k) ?? 0), 0) / Math.max(1, hist.length);
      if (v - expected > best) {
        best = v - expected;
        driver = { key: k, value: v, expected };
      }
    }
    return { ...s, start: buckets[s.index]!.start, metric, driver };
  });
}
