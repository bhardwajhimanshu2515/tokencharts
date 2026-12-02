import * as React from "react";
import { groupBy, percentile, type GroupKey } from "../core/aggregate";
import { formatCost, formatDuration, formatTokens } from "../core/format";
import { totalTokens } from "../core/normalize";
import { leftMarginFor, textWidth, XGrid, YGrid } from "../internal/axes";
import { Empty, Frame, TipRow, TipTitle, type BaseChartProps } from "../internal/Frame";
import { useIndexHover } from "../internal/hooks";
import { linearScale } from "../internal/scale";
import { TooltipAt } from "../internal/StackedColumns";
import { ink, series } from "../internal/theme";
import type { CurrencyProps, DataProps } from "./common";

export interface ModelComparisonChartProps extends BaseChartProps, DataProps, CurrencyProps {
  by?: GroupKey;
  /** x axis. Default `"costPerRequest"`. */
  x?: "costPerRequest" | "costPerMillion";
  /** y axis. Default `"latencyP50"`. */
  y?: "latencyP50" | "latencyP95" | "ttftP50";
  /** Max models plotted (by request count). Default 8. */
  limit?: number;
}

/**
 * Cost vs speed, one labelled dot per model. Bottom-left is cheap and fast;
 * use it to decide which model to route to.
 */
export function ModelComparisonChart({ data, pricing, by = "model", x: xm = "costPerRequest", y: ym = "latencyP50", limit = 8, currency, locale, ...rest }: ModelComparisonChartProps) {
  const height = rest.height ?? 280;
  const pts = React.useMemo(
    () =>
      groupBy(data, by, pricing)
        .sort((a, b) => b.requests - a.requests)
        .slice(0, limit)
        .map((g) => {
          const tokens = totalTokens(g.usage);
          const xv = xm === "costPerRequest" ? (g.requests ? g.cost / g.requests : NaN) : tokens ? (g.cost / tokens) * 1e6 : NaN;
          const yv = ym === "ttftP50" ? percentile(g.ttfts, 50) : percentile(g.latencies, ym === "latencyP95" ? 95 : 50);
          return { g, xv, yv, tokens };
        })
        .filter((p) => Number.isFinite(p.xv) && Number.isFinite(p.yv)),
    [data, by, pricing, xm, ym, limit],
  );
  const fmtX = (v: number) => formatCost(v, { currency, locale });
  const { index, setIndex, svgProps } = useIndexHover(pts.length);
  const xLabel = xm === "costPerRequest" ? "Cost per request" : "Cost per 1M tokens";
  const yLabel = ym === "ttftP50" ? "p50 time to first token" : ym === "latencyP95" ? "p95 latency" : "p50 latency";

  return (
    <Frame
      {...rest}
      defaultAria={`${xLabel} versus ${yLabel} by model`}
      table={{ columns: ["Model", xLabel, yLabel, "Requests"], rows: pts.map((p) => [p.g.key, fmtX(p.xv), formatDuration(p.yv), p.g.requests]) }}
    >
      {(width) => {
        if (!pts.length) return <Empty width={width} height={height} message="Needs cost and latency data" />;
        const y = linearScale([0, Math.max(...pts.map((p) => p.yv))], [height - 44, 12], true, 4);
        const yFmt = (v: number) => (v === 0 ? "0" : v >= 1000 ? `${v / 1000}s` : `${v}ms`);
        const left = leftMarginFor(y.ticks.map(yFmt)) + 14;
        const maxLabel = Math.max(...pts.map((p) => textWidth(p.g.key, 11)));
        const right = Math.min(maxLabel / 2 + 10, 80);
        const x = linearScale([0, Math.max(...pts.map((p) => p.xv))], [left, width - right], true, 4);
        const hovered = index;
        // label placement: right of dot, flip left near the edge, nudge to avoid overlaps
        type Box = { x0: number; y0: number; x1: number; y1: number };
        const hit = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
        const dots: Box[] = pts.map((p) => ({ x0: x(p.xv) - 7, y0: y(p.yv) - 7, x1: x(p.xv) + 7, y1: y(p.yv) + 7 }));
        const placed: Box[] = [];
        const labels = pts.map((p) => {
          const cx = x(p.xv);
          const cy = y(p.yv);
          const w = textWidth(p.g.key, 11);
          // try right, left, above, below; first spot that is inside the plot and clear of dots and labels wins
          const candidates: Array<{ lx: number; ly: number; anchor: "start" | "end" | "middle" }> = [
            { lx: cx + 10, ly: cy, anchor: "start" },
            { lx: cx - 10, ly: cy, anchor: "end" },
            { lx: cx, ly: cy - 15, anchor: "middle" },
            { lx: cx, ly: cy + 16, anchor: "middle" },
            { lx: cx + 10, ly: cy - 13, anchor: "start" },
            { lx: cx + 10, ly: cy + 13, anchor: "start" },
            { lx: cx - 10, ly: cy - 13, anchor: "end" },
            { lx: cx - 10, ly: cy + 13, anchor: "end" },
          ];
          const boxOf = (c: (typeof candidates)[number]): Box => {
            const x0 = c.anchor === "start" ? c.lx : c.anchor === "end" ? c.lx - w : c.lx - w / 2;
            return { x0, y0: c.ly - 7, x1: x0 + w, y1: c.ly + 7 };
          };
          const ok = (b: Box) => b.x0 >= 0 && b.x1 <= width && b.y0 >= 0 && b.y1 <= height - 30 && !placed.some((o) => hit(o, b)) && !dots.some((d) => hit(d, b));
          const choice = candidates.find((c) => ok(boxOf(c))) ?? candidates[0]!;
          placed.push(boxOf(choice));
          return choice;
        });
        return (
          <>
            <svg width={width} height={height} {...svgProps}>
              <YGrid y={y} x0={left} x1={width - right} format={yFmt} />
              <XGrid x={x} y0={12} y1={height - 44} format={(v) => fmtX(v).replace(/\.00$/, "")} />
              <text x={(left + width - right) / 2} y={height - 6} textAnchor="middle" fontSize={11} fill={ink.secondary}>
                {xLabel} →
              </text>
              <text transform={`translate(12 ${(height - 44) / 2}) rotate(-90)`} textAnchor="middle" fontSize={11} fill={ink.secondary}>
                {yLabel} →
              </text>
              {pts.map((p, i) => (
                <g key={p.g.key} opacity={hovered == null || hovered === i ? 1 : 0.4} onPointerEnter={() => setIndex(i)}>
                  <circle cx={x(p.xv)} cy={y(p.yv)} r={12} fill="transparent" />
                  <circle cx={x(p.xv)} cy={y(p.yv)} r={5} fill={series(0)} stroke={ink.surface} strokeWidth={2} />
                  <text x={labels[i]!.lx} y={labels[i]!.ly} dy="0.35em" textAnchor={labels[i]!.anchor} fontSize={11} fill={ink.primary}>
                    {p.g.key}
                  </text>
                </g>
              ))}
            </svg>
            {hovered != null && (
              <TooltipAt x={x(pts[hovered]!.xv)} y={y(pts[hovered]!.yv)} width={width}>
                <TipTitle>{pts[hovered]!.g.key}</TipTitle>
                <TipRow label={xLabel} value={fmtX(pts[hovered]!.xv)} />
                <TipRow label={yLabel} value={formatDuration(pts[hovered]!.yv)} />
                <TipRow label="Requests" value={pts[hovered]!.g.requests.toLocaleString("en-US")} />
                <TipRow label="Tokens" value={formatTokens(pts[hovered]!.tokens)} />
              </TooltipAt>
            )}
          </>
        );
      }}
    </Frame>
  );
}
