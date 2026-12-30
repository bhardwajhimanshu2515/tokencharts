import { bucketByTime, bucketStart, percentile, toDate } from "../core/aggregate";
import { formatDuration } from "../core/format";
import { throughput } from "../core/waste";
import type { BaseChartProps } from "../internal/Frame";
import { TipRow } from "../internal/Frame";
import { Lines } from "../internal/Lines";
import { series } from "../internal/theme";
import { axisTimeLabel, timeLabel, timeMarks, type Annotation, type DataProps, type TimeProps } from "./common";

export interface LatencyChartProps extends BaseChartProps, Omit<DataProps, "pricing">, TimeProps {
  /**
   * `"latency"` (total, default), `"ttft"` (time to first token) or
   * `"throughput"` (output tokens per second after the first token).
   */
  metric?: "latency" | "ttft" | "throughput";
  /** Percentiles to draw. Default [50, 95, 99] (for throughput: [50, 10], since low is bad). Max 4. */
  percentiles?: number[];
  /** Draw a dashed target line, e.g. `{ value: 2000, label: "SLO 2 s" }`. */
  target?: { value: number; label: string };
  /** Notes on the time axis: deploys, model upgrades, incidents… */
  annotations?: Annotation[];
}

const fmtTps = (v: number) => `${v >= 100 ? Math.round(v) : v.toFixed(1)} tok/s`;

/**
 * p50 / p95 / p99 latency, time-to-first-token or generation throughput per time bucket.
 */
export function LatencyChart({ data, granularity = "hour", start, end, metric = "latency", percentiles, target, formatTime, annotations, ...rest }: LatencyChartProps) {
  const buckets = bucketByTime(data, { granularity, start, end });
  const ps = (percentiles ?? (metric === "throughput" ? [50, 10] : [50, 95, 99])).slice(0, 4);
  let valuesOf: (i: number) => number[];
  if (metric === "throughput") {
    const idx = new Map(buckets.map((b, i) => [b.start.getTime(), i]));
    const per: number[][] = buckets.map(() => []);
    for (const r of data) {
      const i = idx.get(bucketStart(toDate(r.timestamp), granularity).getTime());
      const tps = throughput(r);
      if (i != null && Number.isFinite(tps)) per[i]!.push(tps);
    }
    valuesOf = (i) => per[i]!;
  } else valuesOf = (i) => (metric === "ttft" ? buckets[i]!.ttfts : buckets[i]!.latencies);
  const lines = ps.map((pc, i) => ({
    key: `p${pc}`,
    label: `p${pc}`,
    color: series(i),
    values: buckets.map((_, b) => percentile(valuesOf(b), pc)),
  }));
  const fmt = metric === "throughput" ? fmtTps : formatDuration;
  const { markers } = timeMarks(buckets.map((b) => b.start), granularity, { data, metric: "requests", format: fmt, annotations });
  return (
    <Lines
      {...rest}
      defaultAria={metric === "ttft" ? "Time to first token percentiles" : metric === "throughput" ? "Output tokens per second" : "Latency percentiles"}
      categories={buckets.map((b) => (formatTime ? formatTime(b.start) : timeLabel(b.start, granularity)))}
      axisLabels={buckets.map((b) => (formatTime ? formatTime(b.start) : axisTimeLabel(b.start, granularity)))}
      series={lines}
      format={fmt}
      axisFormat={metric === "throughput" ? (v) => String(v) : (v) => (v === 0 ? "0" : v >= 1000 ? `${v / 1000}s` : `${v}ms`)}
      reference={target}
      markers={markers}
      extraTip={(i) => <TipRow label="Requests" value={buckets[i]!.requests.toLocaleString("en-US")} />}
    />
  );
}
