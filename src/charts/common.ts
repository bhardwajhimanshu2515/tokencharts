import { bucketStart, nextBucket, toDate, type Granularity } from "../core/aggregate";
import { detectSpikes, type DetectSpikesOptions, type SpikeMetric } from "../core/anomaly";
import type { PricingTable, UsageRecord } from "../core/types";
import type { Marker, Overlay } from "../internal/marks";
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

export interface Annotation {
  /** When it happened; it is drawn on the bucket that contains this time. */
  at: Date | string | number;
  label: string;
  color?: string;
}

export interface MarkProps {
  /** Notes on the time axis: deploys, prompt changes, incidents… */
  annotations?: Annotation[];
  /**
   * Flag buckets that jump well above normal (robust z-score against the
   * previous buckets) and name the model behind each jump. `true` or options.
   */
  spikes?: boolean | Omit<DetectSpikesOptions, "granularity" | "metric" | "pricing" | "start" | "end">;
  /** Records of a comparison period, drawn as a dashed line aligned bucket by bucket from the start. */
  previous?: UsageRecord[];
  /** Legend label for `previous`. Default "Previous period". */
  previousLabel?: string;
  /** Called when the user drags across (or presses Enter on) buckets. `end` is exclusive. */
  onRangeSelect?: (range: { start: Date; end: Date }) => void;
  /** Highlight a time range; buckets outside it are dimmed. */
  selectedRange?: { start: Date | string | number; end: Date | string | number } | null;
}

/** Shared logic behind `MarkProps` for bucketed time charts. */
export function timeMarks(
  starts: Date[],
  g: Granularity,
  opts: MarkProps & { data: UsageRecord[]; pricing?: PricingTable; metric: SpikeMetric; format: (v: number) => string; start?: Date | string | number; end?: Date | string | number; previousValues?: (prev: UsageRecord[]) => number[] },
): { markers: Marker[]; overlay?: Overlay; onRangeSelect?: (i0: number, i1: number) => void; selected: [number, number] | null } {
  const idx = new Map(starts.map((s, i) => [s.getTime(), i]));
  const at = (t: Date | string | number) => idx.get(bucketStart(toDate(t), g).getTime());
  const markers: Marker[] = [];
  if (opts.spikes) {
    const o = opts.spikes === true ? {} : opts.spikes;
    for (const s of detectSpikes(opts.data, { ...o, granularity: g, metric: opts.metric, pricing: opts.pricing, start: opts.start, end: opts.end })) {
      const i = idx.get(s.start.getTime());
      if (i == null) continue;
      const who = s.driver ? ` · mostly ${s.driver.key}` : "";
      markers.push({ index: i, kind: "spike", label: `${Number.isFinite(s.ratio) ? s.ratio.toFixed(1) + "×" : "far above"} normal`, detail: `usual ${opts.format(s.expected)}${who}` });
    }
  }
  for (const a of opts.annotations ?? []) {
    const i = at(a.at);
    if (i != null) markers.push({ index: i, kind: "note", label: a.label, color: a.color });
  }
  let overlay: Overlay | undefined;
  if (opts.previous && opts.previousValues) {
    const vals = opts.previousValues(opts.previous);
    overlay = { label: opts.previousLabel ?? "Previous period", values: starts.map((_, i) => vals[i] ?? NaN) };
  }
  let selected: [number, number] | null = null;
  if (opts.selectedRange && starts.length) {
    const s = toDate(opts.selectedRange.start).getTime();
    const e = toDate(opts.selectedRange.end).getTime();
    const inside = starts.map((d, i) => [d.getTime(), i] as const).filter(([t]) => t >= bucketStart(new Date(s), g).getTime() && t < e);
    if (inside.length) selected = [inside[0]![1], inside[inside.length - 1]![1]];
  }
  const onRangeSelect = opts.onRangeSelect
    ? (i0: number, i1: number) => opts.onRangeSelect!({ start: starts[i0]!, end: nextBucket(starts[i1]!, g) })
    : undefined;
  return { markers, overlay, onRangeSelect, selected };
}
