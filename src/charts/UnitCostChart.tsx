import { bucketByTime, groupBy, keyOf, topGroups, type GroupKey } from "../core/aggregate";
import { formatCost } from "../core/format";
import { totalTokens } from "../core/normalize";
import type { BaseChartProps } from "../internal/Frame";
import { Lines } from "../internal/Lines";
import { colorScale, series } from "../internal/theme";
import { axisTimeLabel, timeLabel, type CurrencyProps, type DataProps, type TimeProps } from "./common";

export interface UnitCostChartProps extends BaseChartProps, DataProps, TimeProps, CurrencyProps {
  /** `"perMillion"` — blended cost per 1M tokens (default); `"perRequest"` — average cost per request. */
  metric?: "perMillion" | "perRequest";
  /** Draw one line per model / tag (max 4) instead of one overall line. */
  by?: GroupKey;
  colors?: Record<string, string>;
}

/**
 * Unit economics over time. Flat unit cost with rising volume is healthy growth;
 * rising unit cost points at prompt bloat, a pricier model, or a broken cache.
 */
export function UnitCostChart({ data, pricing, granularity = "day", start, end, metric = "perMillion", by, colors, currency, locale, formatTime, ...rest }: UnitCostChartProps) {
  const buckets = bucketByTime(data, { granularity, pricing, start, end });
  const unit = (cost: number, tokens: number, reqs: number) =>
    metric === "perMillion" ? (tokens ? (cost / tokens) * 1e6 : NaN) : reqs ? cost / reqs : NaN;
  let lines;
  if (by) {
    const groups = topGroups(groupBy(data, by, pricing), 4).filter((g) => g.key !== "Other");
    const color = colorScale(groups.map((g) => g.key), colors);
    lines = groups.map((g) => {
      const sub = data.filter((r) => keyOf(r, by) === g.key);
      const bs = bucketByTime(sub, { granularity, pricing, start: buckets[0]?.start, end: buckets[buckets.length - 1]?.start });
      return { key: g.key, label: g.key, color: color(g.key), values: bs.map((b) => unit(b.cost, totalTokens(b.usage), b.requests)) };
    });
  } else {
    lines = [{ key: "unit", label: metric === "perMillion" ? "Cost per 1M tokens" : "Cost per request", color: series(0), values: buckets.map((b) => unit(b.cost, totalTokens(b.usage), b.requests)) }];
  }
  return (
    <Lines
      {...rest}
      defaultAria={metric === "perMillion" ? "Cost per million tokens over time" : "Cost per request over time"}
      categories={buckets.map((b) => (formatTime ? formatTime(b.start) : timeLabel(b.start, granularity)))}
      axisLabels={buckets.map((b) => (formatTime ? formatTime(b.start) : axisTimeLabel(b.start, granularity)))}
      series={lines}
      format={(v) => formatCost(v, { currency, locale })}
    />
  );
}
