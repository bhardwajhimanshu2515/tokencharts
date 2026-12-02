import * as React from "react";
import { histogram, percentile } from "../core/aggregate";
import { recordCost } from "../core/cost";
import { formatCost, formatDuration, formatTokens } from "../core/format";
import { totalTokens } from "../core/normalize";
import { leftMarginFor, YGrid } from "../internal/axes";
import { Empty, Frame, TipRow, TipTitle, type BaseChartProps } from "../internal/Frame";
import { useIndexHover } from "../internal/hooks";
import { linearScale, niceTicks } from "../internal/scale";
import { barPath } from "../internal/shapes";
import { TooltipAt } from "../internal/StackedColumns";
import { ink, series } from "../internal/theme";
import type { CurrencyProps, DataProps } from "./common";

export interface CostHistogramProps extends BaseChartProps, DataProps, CurrencyProps {
  /** What to distribute. Default `"cost"` (per request). */
  metric?: "cost" | "tokens" | "inputTokens" | "outputTokens" | "latency" | "ttft";
  bins?: number;
  /** Log-scale bins — usually right for cost and tokens, which have long tails. Default true for cost/tokens. */
  log?: boolean;
  /** Percentile markers. Default [50, 95]. */
  markers?: number[];
}

/**
 * Distribution of cost (or tokens, or latency) per request, with p50 / p95 markers —
 * spot the handful of runaway calls that dominate the bill.
 */
export function CostHistogram({ data, pricing, metric = "cost", bins = 24, log, markers = [50, 95], currency, locale, ...rest }: CostHistogramProps) {
  const height = rest.height ?? 220;
  const useLog = log ?? !(metric === "latency" || metric === "ttft");
  const values = React.useMemo(
    () =>
      data
        .map((r) => {
          switch (metric) {
            case "cost":
              return recordCost(r, pricing) / (r.requests ?? 1);
            case "tokens":
              return totalTokens(r.usage) / (r.requests ?? 1);
            case "inputTokens":
              return (r.usage.input + r.usage.cachedInput + r.usage.cacheWrite) / (r.requests ?? 1);
            case "outputTokens":
              return (r.usage.output + r.usage.reasoning) / (r.requests ?? 1);
            case "latency":
              return r.latencyMs ?? NaN;
            case "ttft":
              return r.ttftMs ?? NaN;
          }
        })
        .filter((v) => Number.isFinite(v)),
    [data, pricing, metric],
  );
  const hist = React.useMemo(() => histogram(values, bins, { log: useLog }), [values, bins, useLog]);
  const fmt =
    metric === "cost"
      ? (v: number) => formatCost(v, { currency, locale })
      : metric === "latency" || metric === "ttft"
        ? formatDuration
        : (v: number) => formatTokens(v);
  const { index, setIndex, svgProps } = useIndexHover(hist.length);
  const marks = markers.map((m) => ({ p: m, v: percentile(values, m) }));

  return (
    <Frame
      {...rest}
      defaultAria={`Distribution of ${metric} per request`}
      table={{ columns: ["From", "To", "Requests"], rows: hist.map((b) => [fmt(b.x0), fmt(b.x1), b.count]) }}
    >
      {(width) => {
        if (!hist.length) return <Empty width={width} height={height} />;
        const y = linearScale([0, Math.max(...hist.map((b) => b.count))], [height - 40, 18], true, 4);
        const left = leftMarginFor(y.ticks.map(String));
        const right = 10;
        const tf = useLog ? Math.log10 : (v: number) => v;
        const lo = tf(hist[0]!.x0);
        const hi = tf(hist[hist.length - 1]!.x1);
        const xv = (v: number) => left + ((tf(v) - lo) / (hi - lo || 1)) * (width - left - right);
        const hovered = index;
        // a few x tick labels at bin edges
        const tickVals = axisTicks(hist[0]!.x0, hist[hist.length - 1]!.x1, useLog);
        return (
          <>
            <svg width={width} height={height} {...svgProps}>
              <YGrid y={y} x0={left} x1={width - right} format={(v) => v.toLocaleString("en-US")} />
              {hist.map((b, i) => {
                const x0 = xv(b.x0) + 1;
                const x1 = xv(b.x1) - 1; // 2px surface gap between touching bars
                return (
                  <path
                    key={i}
                    d={barPath(x0, y(b.count), Math.max(0, x1 - x0), y(0) - y(b.count), "up", 4)}
                    fill={series(0)}
                    opacity={hovered == null || hovered === i ? 1 : 0.45}
                    onPointerEnter={() => setIndex(i)}
                  />
                );
              })}
              {marks.map((m, i) =>
                Number.isFinite(m.v) ? (
                  <g key={m.p}>
                    <line x1={xv(m.v)} x2={xv(m.v)} y1={14 + i * 0} y2={height - 40} stroke={ink.primary} strokeDasharray="3 3" />
                    <text x={xv(m.v)} y={10} textAnchor={xv(m.v) > width - 60 ? "end" : "middle"} fontSize={11} fill={ink.primary}>
                      p{m.p} {fmt(m.v)}
                    </text>
                  </g>
                ) : null,
              )}
              <g aria-hidden>
                {tickVals.map((v) => (
                  <g key={v}>
                    <line x1={xv(v)} x2={xv(v)} y1={height - 40} y2={height - 36} stroke={ink.axis} />
                    <text x={xv(v)} y={height - 24} textAnchor="middle" fontSize={11} fill={ink.secondary}>
                      {fmt(v)}
                    </text>
                  </g>
                ))}
                <text x={(left + width - right) / 2} y={height - 6} textAnchor="middle" fontSize={11} fill={ink.secondary}>
                  {LABEL[metric]} per request{useLog ? " (log scale)" : ""}
                </text>
              </g>
              {hist.map((b, i) => (
                <rect key={i} x={xv(b.x0)} y={0} width={Math.max(1, xv(b.x1) - xv(b.x0))} height={height - 40} fill="transparent" onPointerEnter={() => setIndex(i)} onPointerMove={() => setIndex(i)} />
              ))}
            </svg>
            {hovered != null && (
              <TooltipAt x={xv(hist[hovered]!.x1)} y={y(hist[hovered]!.count)} width={width}>
                <TipTitle>
                  {fmt(hist[hovered]!.x0)} – {fmt(hist[hovered]!.x1)}
                </TipTitle>
                <TipRow color={series(0)} label="Requests" value={hist[hovered]!.count.toLocaleString("en-US")} />
                <TipRow label="Share" value={`${((hist[hovered]!.count / values.length) * 100).toFixed(1)}%`} />
              </TooltipAt>
            )}
          </>
        );
      }}
    </Frame>
  );
}

const LABEL = { cost: "Cost", tokens: "Tokens", inputTokens: "Input tokens", outputTokens: "Output tokens", latency: "Latency", ttft: "Time to first token" } as const;

/** Round tick values inside [lo, hi]: 1-2-5 steps per decade on a log axis, nice linear steps otherwise. */
function axisTicks(lo: number, hi: number, log: boolean): number[] {
  if (!log) {
    const t = niceTicks(lo, hi, 4).filter((v) => v >= lo && v <= hi);
    return t.length >= 2 ? t : [lo, hi];
  }
  const out: number[] = [];
  for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) {
    for (const m of [1, 2, 5]) {
      const v = Number.parseFloat((m * 10 ** e).toPrecision(6));
      if (v >= lo && v <= hi) out.push(v);
    }
  }
  if (out.length <= 6) return out;
  const decades = out.filter((v) => /^1(e|$|0*$)/.test(v.toExponential().split("e")[0]!.replace(".", "")) || Math.log10(v) % 1 === 0);
  return decades.length >= 2 ? decades : out.filter((_, i) => i % 2 === 0);
}
