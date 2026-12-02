import * as React from "react";
import { bucketByTime, percentile, summarize, type Granularity, type UsageSummary as Summary } from "../core/aggregate";
import { formatCost, formatDuration, formatPercent, formatTokens } from "../core/format";
import { totalTokens } from "../core/normalize";
import type { UsageRecord } from "../core/types";
import { FONT, ink } from "../internal/theme";
import { Sparkline } from "./Sparkline";
import type { CurrencyProps, DataProps } from "./common";

export type SummaryMetric = "cost" | "tokens" | "requests" | "avgCostPerRequest" | "costPerMillion" | "cacheHitRate" | "p50Latency" | "p95Latency";

export interface UsageSummaryProps extends DataProps, CurrencyProps {
  /** The comparison period (e.g. the previous 30 days) for deltas. */
  previous?: UsageRecord[];
  /** Tiles to show, in order. Default: cost, tokens, requests, avg cost / request. */
  metrics?: SummaryMetric[];
  /** Sparkline bucket size. Default `"day"`; `false` hides sparklines. */
  sparkline?: Granularity | false;
  /** Label for the comparison, e.g. "vs last month". Default "vs previous period". */
  compareLabel?: string;
  className?: string;
  style?: React.CSSProperties;
  /** Minimum tile width in px. Default 170. */
  minTileWidth?: number;
}

interface MetricDef {
  label: string;
  get: (s: Summary) => number;
  fmt: (v: number, c: CurrencyProps) => string;
  /** +1: up is good, -1: up is bad, 0: neutral. */
  goodWhen: 1 | -1 | 0;
  spark: (records: UsageRecord[], g: Granularity, pricing?: DataProps["pricing"]) => number[];
}

const spark = (f: (b: ReturnType<typeof bucketByTime>[number]) => number) => (records: UsageRecord[], g: Granularity, pricing?: DataProps["pricing"]) =>
  bucketByTime(records, { granularity: g, pricing }).map(f);

const METRICS: Record<SummaryMetric, MetricDef> = {
  cost: { label: "Total cost", get: (s) => s.cost, fmt: (v, c) => formatCost(v, c), goodWhen: -1, spark: spark((b) => b.cost) },
  tokens: { label: "Tokens", get: (s) => s.tokens, fmt: (v) => formatTokens(v), goodWhen: 0, spark: spark((b) => totalTokens(b.usage)) },
  requests: { label: "Requests", get: (s) => s.requests, fmt: (v) => formatTokens(v), goodWhen: 0, spark: spark((b) => b.requests) },
  avgCostPerRequest: {
    label: "Avg cost / request",
    get: (s) => s.avgCostPerRequest,
    fmt: (v, c) => formatCost(v, c),
    goodWhen: -1,
    spark: spark((b) => (b.requests ? b.cost / b.requests : NaN)),
  },
  costPerMillion: {
    label: "Cost / 1M tokens",
    get: (s) => s.costPerMillion,
    fmt: (v, c) => formatCost(v, c),
    goodWhen: -1,
    spark: spark((b) => (totalTokens(b.usage) ? (b.cost / totalTokens(b.usage)) * 1e6 : NaN)),
  },
  cacheHitRate: {
    label: "Cache hit rate",
    get: (s) => s.cacheHitRate,
    fmt: (v) => formatPercent(v, 1),
    goodWhen: 1,
    spark: spark((b) => {
      const all = b.usage.input + b.usage.cachedInput + b.usage.cacheWrite;
      return all ? b.usage.cachedInput / all : NaN;
    }),
  },
  p50Latency: { label: "p50 latency", get: (s) => s.p50LatencyMs, fmt: (v) => formatDuration(v), goodWhen: -1, spark: spark((b) => percentile(b.latencies, 50)) },
  p95Latency: { label: "p95 latency", get: (s) => s.p95LatencyMs, fmt: (v) => formatDuration(v), goodWhen: -1, spark: spark((b) => percentile(b.latencies, 95)) },
};

/**
 * KPI tiles — total cost, tokens, requests, unit cost, cache hit rate, latency —
 * each with an optional delta vs a previous period and a sparkline.
 */
export function UsageSummary({
  data,
  pricing,
  previous,
  metrics = ["cost", "tokens", "requests", "avgCostPerRequest"],
  sparkline = "day",
  compareLabel = "vs previous period",
  currency,
  locale,
  className,
  style,
  minTileWidth = 170,
}: UsageSummaryProps) {
  const cur = React.useMemo(() => summarize(data, pricing), [data, pricing]);
  const prev = React.useMemo(() => (previous ? summarize(previous, pricing) : undefined), [previous, pricing]);
  return (
    <div
      className={["tc-summary", className].filter(Boolean).join(" ")}
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(auto-fit, minmax(min(${minTileWidth}px, 100%), 1fr))`,
        gap: 12,
        fontFamily: `var(--tc-font, ${FONT})`,
        color: ink.primary,
        ...style,
      }}
    >
      {metrics.map((m) => {
        const def = METRICS[m];
        const v = def.get(cur);
        const pv = prev ? def.get(prev) : undefined;
        const delta = pv != null && Number.isFinite(pv) && pv !== 0 && Number.isFinite(v) ? (v - pv) / Math.abs(pv) : undefined;
        const trend = sparkline ? def.spark(data, sparkline, pricing) : [];
        return (
          <div
            key={m}
            className="tc-tile"
            style={{
              border: "1px solid var(--tc-border, rgba(11,11,11,0.10))",
              borderRadius: 10,
              padding: "12px 14px",
              background: ink.surface,
              display: "flex",
              flexDirection: "column",
              gap: 4,
              minWidth: 0,
            }}
          >
            <div style={{ fontSize: 12, color: ink.secondary }}>{def.label}</div>
            <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 8 }}>
              <div style={{ fontSize: 24, fontWeight: 600, lineHeight: 1.15, whiteSpace: "nowrap" }}>
                {Number.isFinite(v) ? def.fmt(v, { currency, locale }) : "—"}
              </div>
              {trend.filter(Number.isFinite).length > 1 && <Sparkline values={trend} width={72} height={26} />}
            </div>
            {delta != null && <Delta delta={delta} goodWhen={def.goodWhen} label={compareLabel} />}
          </div>
        );
      })}
    </div>
  );
}

function Delta({ delta, goodWhen, label }: { delta: number; goodWhen: 1 | -1 | 0; label: string }) {
  const up = delta > 0;
  const flat = Math.abs(delta) < 0.0005;
  const good = goodWhen === 0 || flat ? undefined : (up ? 1 : -1) === goodWhen;
  const color = good === undefined ? ink.secondary : good ? "var(--tc-delta-good, #006c10)" : "var(--tc-delta-bad, #b42318)";
  return (
    <div style={{ fontSize: 12, color: ink.secondary, display: "flex", gap: 4, alignItems: "center", flexWrap: "wrap" }}>
      <span style={{ color, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
        <span aria-hidden>{flat ? "→" : up ? "▲" : "▼"}</span> {up ? "+" : ""}
        {(delta * 100).toFixed(Math.abs(delta) < 0.1 ? 1 : 0)}%
      </span>
      <span>{label}</span>
    </div>
  );
}
