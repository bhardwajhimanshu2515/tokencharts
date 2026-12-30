import * as React from "react";
import { groupBy, percentile, topGroups, type Group, type GroupKey } from "../core/aggregate";
import { formatCost, formatDuration, formatTokens } from "../core/format";
import { totalTokens } from "../core/normalize";
import type { UsageRecord } from "../core/types";
import { leftMarginFor, textWidth } from "../internal/axes";
import { Empty, Frame, TipRow, TipTitle, type BaseChartProps } from "../internal/Frame";
import { useIndexHover } from "../internal/hooks";
import { linearScale } from "../internal/scale";
import { barPath } from "../internal/shapes";
import { TooltipAt } from "../internal/StackedColumns";
import { ink, series } from "../internal/theme";
import type { CurrencyProps, DataProps } from "./common";

export type RankMetric = "cost" | "tokens" | "requests" | "costPerRequest" | "latencyP50" | "latencyP95";

export interface CostByModelChartProps extends BaseChartProps, DataProps, CurrencyProps {
  /** Group by model (default), a tag like `"tag:team"` / `"tag:user"`, or a function. */
  by?: GroupKey;
  /** What the bar length shows. Default `"cost"`. */
  metric?: RankMetric;
  /** Max bars; the rest fold into "Other". Default 8. */
  limit?: number;
  /** Bar colour. */
  color?: string;
  /** Records of a comparison period: each bar gets its change, e.g. "▲ 12%". */
  previous?: UsageRecord[];
  /** Called when a bar is clicked (e.g. to filter a dashboard). */
  onSelect?: (key: string) => void;
  /** Highlight one bar; the others are dimmed. */
  selected?: string | null;
}

/**
 * Ranked horizontal bars — "where does the money go?". Works for models, users,
 * teams, features or API keys, and for cost, tokens, requests or latency.
 */
export function CostByModelChart({
  data,
  pricing,
  by = "model",
  metric = "cost",
  limit = 8,
  color = series(0),
  previous,
  onSelect,
  selected,
  currency,
  locale,
  ...rest
}: CostByModelChartProps) {
  const prevByKey = React.useMemo(() => (previous ? new Map(groupBy(previous, by, pricing).map((g) => [g.key, g])) : undefined), [previous, by, pricing]);
  const groups = React.useMemo(() => {
    const g = groupBy(data, by, pricing);
    const folded = metric === "cost" ? topGroups(g, limit) : g;
    return [...folded]
      .sort((a, b) => (a.key === "Other" ? 1 : b.key === "Other" ? -1 : value(b, metric) - value(a, metric)))
      .slice(0, metric === "cost" ? undefined : limit);
  }, [data, by, pricing, metric, limit]);
  const fmt = formatterFor(metric, currency, locale);
  const rowH = 32;
  const height = rest.height ?? Math.max(60, groups.length * rowH + 28);
  const { index, setIndex, svgProps } = useIndexHover(groups.length);
  const total = groups.reduce((a, g) => a + value(g, metric), 0);
  const deltaOf = (g: Group): number | undefined => {
    const pg = prevByKey?.get(g.key);
    if (!pg) return undefined;
    const pv = value(pg, metric);
    return pv ? (value(g, metric) - pv) / pv : undefined;
  };
  const deltaText = (d: number) => `${d >= 0 ? "▲" : "▼"} ${Math.abs(d * 100).toFixed(Math.abs(d) < 0.1 ? 1 : 0)}%`;
  // cost, latency, unit cost: up is bad; tokens/requests: neutral
  const goodWhenDown = metric !== "tokens" && metric !== "requests";

  return (
    <Frame
      {...rest}
      defaultAria={`${METRIC_LABEL[metric]} by ${typeof by === "string" ? by.replace("tag:", "") : "group"}`}
      table={{
        columns: ["Name", METRIC_LABEL[metric], "Cost", "Tokens", "Requests", ...(prevByKey ? ["Change"] : [])],
        rows: groups.map((g) => [
          g.key,
          fmt(value(g, metric)),
          formatCost(g.cost, { currency, locale }),
          formatTokens(totalTokens(g.usage)),
          g.requests,
          ...(prevByKey ? [deltaOf(g) != null ? deltaText(deltaOf(g)!) : "new"] : []),
        ]),
      }}
    >
      {(width) => {
        if (!groups.length) return <Empty width={width} height={height} />;
        const labels = groups.map((g) => g.key);
        const left = Math.min(width * 0.38, leftMarginFor(labels, 12, 60));
        const maxLabel = Math.max(...groups.map((g) => textWidth(fmt(value(g, metric)), 12) + (prevByKey ? textWidth(" ▲ 100%", 11) + 8 : 0)));
        const right = maxLabel + 14;
        const x = linearScale([0, Math.max(...groups.map((g) => value(g, metric))) || 1], [left, width - right], false);
        const plotH = groups.length * rowH;
        const bh = Math.min(20, rowH - 10);
        const hovered = index;
        return (
          <>
            <svg width={width} height={plotH + 4} {...svgProps}>
              <line x1={left} x2={left} y1={0} y2={plotH} stroke={ink.axis} shapeRendering="crispEdges" />
              {groups.map((g, i) => {
                const v = value(g, metric);
                const yMid = i * rowH + rowH / 2;
                const w = Math.max(v > 0 ? 2 : 0, x(v) - left);
                const name = truncate(g.key, left - 12, 12);
                return (
                  <g
                    key={g.key}
                    opacity={(hovered == null || hovered === i) && (!selected || selected === g.key) ? 1 : 0.45}
                    onPointerEnter={() => setIndex(i)}
                    onPointerMove={() => setIndex(i)}
                    onClick={onSelect && g.key !== "Other" ? () => onSelect(g.key) : undefined}
                    style={{ cursor: onSelect && g.key !== "Other" ? "pointer" : undefined }}
                  >
                    <rect x={0} y={i * rowH} width={width} height={rowH} fill="transparent" />
                    <text x={left - 10} y={yMid} dy="0.35em" textAnchor="end" fontSize={12} fill={ink.primary}>
                      <title>{g.key}</title>
                      {name}
                    </text>
                    <path d={barPath(left, yMid - bh / 2, w, bh, "right")} fill={g.key === "Other" ? ink.other : color} />
                    <text x={left + w + 6} y={yMid} dy="0.35em" fontSize={12} fill={ink.primary} style={{ fontVariantNumeric: "tabular-nums" }}>
                      {fmt(v)}
                      {prevByKey &&
                        (() => {
                          const d = deltaOf(g);
                          if (d == null) return g.key === "Other" ? null : <tspan dx={8} fontSize={11} fill={ink.secondary}>new</tspan>;
                          const bad = goodWhenDown ? d > 0 : undefined;
                          const fill = Math.abs(d) < 0.0005 || bad === undefined ? ink.secondary : bad ? "var(--tc-delta-bad, #b42318)" : "var(--tc-delta-good, #006c10)";
                          return (
                            <tspan dx={8} fontSize={11} fontWeight={600} fill={fill}>
                              {deltaText(d)}
                            </tspan>
                          );
                        })()}
                    </text>
                  </g>
                );
              })}
            </svg>
            {hovered != null && (
              <TooltipAt x={Math.min(x(value(groups[hovered]!, metric)), width - 40)} y={hovered * rowH} width={width}>
                <TipTitle>{groups[hovered]!.key}</TipTitle>
                <TipRow label="Cost" value={formatCost(groups[hovered]!.cost, { currency, locale })} />
                {metric === "cost" && total > 0 && <TipRow label="Share of cost" value={`${((groups[hovered]!.cost / total) * 100).toFixed(1)}%`} />}
                <TipRow label="Tokens" value={formatTokens(totalTokens(groups[hovered]!.usage))} />
                <TipRow label="Requests" value={groups[hovered]!.requests.toLocaleString("en-US")} />
                {groups[hovered]!.latencies.length > 0 && <TipRow label="p50 latency" value={formatDuration(percentile(groups[hovered]!.latencies, 50))} />}
                {prevByKey?.get(groups[hovered]!.key) && (
                  <TipRow label={`Previous ${METRIC_LABEL[metric].toLowerCase()}`} value={fmt(value(prevByKey.get(groups[hovered]!.key)!, metric))} />
                )}
              </TooltipAt>
            )}
          </>
        );
      }}
    </Frame>
  );
}

const METRIC_LABEL: Record<RankMetric, string> = {
  cost: "Cost",
  tokens: "Tokens",
  requests: "Requests",
  costPerRequest: "Cost per request",
  latencyP50: "p50 latency",
  latencyP95: "p95 latency",
};

function value(g: Group, m: RankMetric): number {
  switch (m) {
    case "cost":
      return g.cost;
    case "tokens":
      return totalTokens(g.usage);
    case "requests":
      return g.requests;
    case "costPerRequest":
      return g.requests ? g.cost / g.requests : 0;
    case "latencyP50":
      return g.latencies.length ? percentile(g.latencies, 50) : 0;
    case "latencyP95":
      return g.latencies.length ? percentile(g.latencies, 95) : 0;
  }
}

function formatterFor(m: RankMetric, currency?: string, locale?: string): (v: number) => string {
  if (m === "cost" || m === "costPerRequest") return (v) => formatCost(v, { currency, locale });
  if (m === "tokens") return (v) => formatTokens(v);
  if (m === "requests") return (v) => Math.round(v).toLocaleString("en-US");
  return (v) => formatDuration(v);
}

function truncate(s: string, maxPx: number, fontSize: number): string {
  if (textWidth(s, fontSize) <= maxPx) return s;
  let out = s;
  while (out.length > 1 && textWidth(out + "…", fontSize) > maxPx) out = out.slice(0, -1);
  return out + "…";
}

