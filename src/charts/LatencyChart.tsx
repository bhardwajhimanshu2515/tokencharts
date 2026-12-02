import { bucketByTime, percentile } from "../core/aggregate";
import { formatDuration } from "../core/format";
import type { BaseChartProps } from "../internal/Frame";
import { TipRow } from "../internal/Frame";
import { Lines } from "../internal/Lines";
import { series } from "../internal/theme";
import { axisTimeLabel, timeLabel, type DataProps, type TimeProps } from "./common";

export interface LatencyChartProps extends BaseChartProps, Omit<DataProps, "pricing">, TimeProps {
  /** `"latency"` (total, default) or `"ttft"` (time to first token). */
  metric?: "latency" | "ttft";
  /** Percentiles to draw. Default [50, 95, 99]. Max 4. */
  percentiles?: number[];
  /** Draw a dashed target line, e.g. `{ value: 2000, label: "SLO 2 s" }`. */
  target?: { value: number; label: string };
}

/**
 * p50 / p95 / p99 latency (or time-to-first-token) per time bucket.
 */
export function LatencyChart({ data, granularity = "hour", start, end, metric = "latency", percentiles = [50, 95, 99], target, formatTime, ...rest }: LatencyChartProps) {
  const buckets = bucketByTime(data, { granularity, start, end });
  const ps = percentiles.slice(0, 4);
  const lines = ps.map((pc, i) => ({
    key: `p${pc}`,
    label: `p${pc}`,
    color: series(i),
    values: buckets.map((b) => percentile(metric === "ttft" ? b.ttfts : b.latencies, pc)),
  }));
  return (
    <Lines
      {...rest}
      defaultAria={metric === "ttft" ? "Time to first token percentiles" : "Latency percentiles"}
      categories={buckets.map((b) => (formatTime ? formatTime(b.start) : timeLabel(b.start, granularity)))}
      axisLabels={buckets.map((b) => (formatTime ? formatTime(b.start) : axisTimeLabel(b.start, granularity)))}
      series={lines}
      format={formatDuration}
      axisFormat={(v) => (v === 0 ? "0" : v >= 1000 ? `${v / 1000}s` : `${v}ms`)}
      reference={target}
      extraTip={(i) => <TipRow label="Requests" value={buckets[i]!.requests.toLocaleString("en-US")} />}
    />
  );
}
