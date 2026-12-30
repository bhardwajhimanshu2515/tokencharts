import * as React from "react";
import { percentile, toDate } from "../core/aggregate";
import { recordCost } from "../core/cost";
import { formatCost, formatDuration, formatTokens } from "../core/format";
import { totalTokens } from "../core/normalize";
import { TOKEN_KINDS, type UsageRecord } from "../core/types";
import { type BaseChartProps } from "../internal/Frame";
import { StackedColumns } from "../internal/StackedColumns";
import { ink, series, status, TOKEN_KIND_COLOR, TOKEN_KIND_LABEL } from "../internal/theme";
import type { CurrencyProps, DataProps } from "./common";

export interface LiveUsageChartProps extends BaseChartProps, DataProps, CurrencyProps {
  /** How much history to show. Default 5 minutes. */
  windowMs?: number;
  /** Bar size. Default 10 seconds. */
  bucketMs?: number;
  /** What the bars show. Default `"tokens"` (stacked by token type). */
  metric?: "tokens" | "cost" | "requests";
  /** Freeze the clock (for tests, screenshots or replays). Otherwise it ticks every bucket. */
  now?: Date | string | number;
  /** Stop the clock. */
  paused?: boolean;
}

/** Re-renders every `ms` with the current time (no timer on the server or when frozen). */
function useNow(ms: number, fixed?: Date | string | number, paused?: boolean): number {
  const [now, setNow] = React.useState(() => (fixed != null ? toDate(fixed).getTime() : Date.now()));
  React.useEffect(() => {
    if (fixed != null) {
      setNow(toDate(fixed).getTime());
      return;
    }
    if (paused) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), Math.max(250, Math.min(ms, 5000)));
    return () => clearInterval(id);
  }, [ms, fixed == null ? undefined : toDate(fixed).getTime(), paused]);
  return now;
}

/**
 * Keep a rolling window of usage records in state, for `LiveUsageChart`.
 *
 * ```tsx
 * const live = useLiveUsage();
 * useEffect(() => socket.on("llm-call", live.push), []);
 * <LiveUsageChart data={live.records} pricing={pricing} />
 * ```
 */
export function useLiveUsage({ windowMs = 5 * 60_000, max = 10_000 }: { windowMs?: number; max?: number } = {}) {
  const [records, setRecords] = React.useState<UsageRecord[]>([]);
  const push = React.useCallback(
    (r: UsageRecord | UsageRecord[]) =>
      setRecords((cur) => {
        const cutoff = Date.now() - windowMs;
        const next = cur.concat(r).filter((x) => toDate(x.timestamp).getTime() >= cutoff);
        return next.length > max ? next.slice(next.length - max) : next;
      }),
    [windowMs, max],
  );
  const clear = React.useCallback(() => setRecords([]), []);
  return { records, push, clear };
}

const two = (n: number) => String(n).padStart(2, "0");
const clock = (t: number) => {
  const d = new Date(t);
  return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
};

/**
 * Real-time view of the last few minutes: tokens (or cost, or requests) in small
 * buckets that scroll as time passes, plus current tokens/sec, spend per minute
 * and time to first token. Labels use the viewer's local time.
 */
export function LiveUsageChart({ data, pricing, windowMs = 5 * 60_000, bucketMs = 10_000, metric = "tokens", now: fixedNow, paused, currency, locale, ...rest }: LiveUsageChartProps) {
  const now = useNow(bucketMs, fixedNow, paused);
  const n = Math.max(1, Math.round(windowMs / bucketMs));
  const lastStart = Math.floor(now / bucketMs) * bucketMs;
  const first = lastStart - (n - 1) * bucketMs;
  const fmtCost = (v: number) => formatCost(v, { currency, locale });

  const { buckets, rate } = React.useMemo(() => {
    const b = Array.from({ length: n }, () => ({ usage: { input: 0, cachedInput: 0, cacheWrite: 0, output: 0, reasoning: 0 }, cost: 0, requests: 0 }));
    let tok60 = 0;
    let cost60 = 0;
    let req60 = 0;
    const ttft60: number[] = [];
    for (const r of data) {
      const t = toDate(r.timestamp).getTime();
      if (t > now) continue;
      const i = Math.floor((t - first) / bucketMs);
      const cost = recordCost(r, pricing);
      if (i >= 0 && i < n) {
        for (const k of TOKEN_KINDS) b[i]!.usage[k] += r.usage[k];
        b[i]!.cost += cost;
        b[i]!.requests += r.requests ?? 1;
      }
      if (now - t <= 60_000) {
        tok60 += totalTokens(r.usage);
        cost60 += cost;
        req60 += r.requests ?? 1;
        if (typeof r.ttftMs === "number") ttft60.push(r.ttftMs);
      }
    }
    return { buckets: b, rate: { tps: tok60 / 60, costPerMin: cost60, reqPerMin: req60, ttft: percentile(ttft60, 50) } };
  }, [data, pricing, now, first, n, bucketMs]);

  const starts = buckets.map((_, i) => first + i * bucketMs);
  const series_ =
    metric === "tokens"
      ? TOKEN_KINDS.filter((k) => buckets.some((b) => b.usage[k] > 0)).map((k) => ({ key: k, label: TOKEN_KIND_LABEL[k], color: TOKEN_KIND_COLOR[k], values: buckets.map((b) => b.usage[k]) }))
      : [{ key: metric, label: metric === "cost" ? "Cost" : "Requests", color: series(0), values: buckets.map((b) => (metric === "cost" ? b.cost : b.requests)) }];
  const fmt = metric === "cost" ? fmtCost : metric === "tokens" ? (v: number) => formatTokens(v) : (v: number) => Math.round(v).toLocaleString("en-US");
  const live = fixedNow == null && !paused;

  const header = (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: "4px 18px", fontSize: 13, color: ink.secondary, margin: "0 0 10px" }}>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600, color: live ? status.critical : ink.secondary, fontSize: 11, letterSpacing: 0.6 }}>
        <svg width={8} height={8} aria-hidden>
          <circle cx={4} cy={4} r={4} fill={live ? status.critical : ink.axis}>
            {live && <animate attributeName="opacity" values="1;0.25;1" dur="1.6s" repeatCount="indefinite" />}
          </circle>
        </svg>
        {live ? "LIVE" : paused ? "PAUSED" : "SNAPSHOT"}
      </span>
      <Big value={`${formatTokens(rate.tps)}`} unit="tok/s" />
      <Big value={fmtCost(rate.costPerMin)} unit="/min" />
      <Big value={rate.reqPerMin.toLocaleString("en-US")} unit="req/min" />
      {Number.isFinite(rate.ttft) && <Big value={formatDuration(rate.ttft)} unit="p50 TTFT" />}
    </div>
  );

  return (
    <StackedColumns
      {...rest}
      header={header}
      defaultAria={`Live ${metric}, last ${Math.round(windowMs / 60_000)} minutes`}
      categories={starts.map((t) => `${clock(t)} – ${clock(t + bucketMs)}`)}
      axisLabels={starts.map((t) => {
        const ago = Math.round((now - t) / 1000);
        return ago < bucketMs / 1000 ? "now" : ago >= 60 ? `-${Math.floor(ago / 60)}:${two(ago % 60)}` : `-${ago}s`;
      })}
      series={series_}
      format={fmt}
      totalLabel={metric === "tokens" ? "Total tokens" : null}
    />
  );
}

function Big({ value, unit }: { value: string; unit: string }) {
  return (
    <span>
      <b style={{ fontSize: 18, color: ink.primary, fontVariantNumeric: "tabular-nums" }}>{value}</b> {unit}
    </span>
  );
}
