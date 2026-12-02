import * as React from "react";
import { bucketByTime, toDate } from "../core/aggregate";
import { formatCost, formatDate, formatTokens } from "../core/format";
import { totalTokens } from "../core/normalize";
import { Empty, Frame, TipRow, TipTitle, type BaseChartProps } from "../internal/Frame";
import { useIndexHover } from "../internal/hooks";
import { TooltipAt } from "../internal/StackedColumns";
import { ink } from "../internal/theme";
import type { CurrencyProps, DataProps } from "./common";

const RAMP = ["#b6d5f8", "#84b9f3", "#519ced", "#2370cd", "#0f4a96"];
const seq = (i: number) => `var(--tc-seq-${i + 1}, ${RAMP[i]})`;
const WEEKDAYS = ["Mon", "", "Wed", "", "Fri", "", ""];

export interface UsageHeatmapProps extends BaseChartProps, DataProps, CurrencyProps {
  /** What colours each day. Default `"tokens"`. */
  metric?: "tokens" | "cost" | "requests";
  /** Range to show. Defaults to the data's range (at most ~53 weeks back from the last day). */
  start?: Date | string | number;
  end?: Date | string | number;
  /** Cell size in px. Default: fit the width, between 8 and 16. */
  cellSize?: number;
}

/**
 * A GitHub-style calendar of daily usage — weeks across, weekdays down.
 */
export function UsageHeatmap({ data, pricing, metric = "tokens", start, end, cellSize, currency, locale, ...rest }: UsageHeatmapProps) {
  const days = React.useMemo(() => {
    const lastTs = end ?? (data.length ? Math.max(...data.map((r) => toDate(r.timestamp).getTime())) : undefined);
    const firstTs = start ?? (data.length ? Math.max(Math.min(...data.map((r) => toDate(r.timestamp).getTime())), (lastTs as number) - 370 * 86_400_000) : undefined);
    if (firstTs == null || lastTs == null) return [];
    return bucketByTime(data, { granularity: "day", pricing, start: firstTs, end: lastTs });
  }, [data, pricing, start, end]);
  const val = (i: number) => {
    const d = days[i]!;
    return metric === "cost" ? d.cost : metric === "requests" ? d.requests : totalTokens(d.usage);
  };
  const fmt = metric === "cost" ? (v: number) => formatCost(v, { currency, locale }) : metric === "requests" ? (v: number) => v.toLocaleString("en-US") : (v: number) => formatTokens(v);
  const max = days.length ? Math.max(...days.map((_, i) => val(i))) : 0;
  const level = (v: number) => (v <= 0 || max <= 0 ? -1 : Math.min(4, Math.floor((v / max) * 5 - 1e-9)));
  const { index, setIndex, svgProps } = useIndexHover(days.length);

  return (
    <Frame
      {...rest}
      defaultAria={`Daily ${metric} heatmap`}
      table={{ columns: ["Date", metric], rows: days.map((d, i) => [formatDate(d.start), fmt(val(i))]) }}
    >
      {(width) => {
        if (!days.length) return <Empty width={width} height={rest.height ?? 120} />;
        const firstDow = (days[0]!.start.getUTCDay() + 6) % 7;
        const weeks = Math.ceil((firstDow + days.length) / 7);
        const left = 30;
        const gap = 3;
        const size = cellSize ?? Math.max(8, Math.min(16, Math.floor((width - left) / weeks) - gap));
        const top = 16;
        const h = top + 7 * (size + gap) + 26;
        const pos = (i: number) => {
          const k = firstDow + i;
          return { x: left + Math.floor(k / 7) * (size + gap), y: top + (k % 7) * (size + gap) };
        };
        const hovered = index;
        let lastMonth = -1;
        return (
          <>
            <svg width={width} height={h} {...svgProps}>
              {days.map((d, i) => {
                const m = d.start.getUTCMonth();
                if (d.start.getUTCDate() <= 7 && ((firstDow + i) % 7 === 0 || i === 0) && m !== lastMonth) {
                  lastMonth = m;
                  return (
                    <text key={`m${i}`} x={pos(i).x} y={10} fontSize={10} fill={ink.secondary}>
                      {formatDate(d.start, "month").split(" ")[0]}
                    </text>
                  );
                }
                return null;
              })}
              {WEEKDAYS.map((w, r) =>
                w ? (
                  <text key={w} x={left - 6} y={top + r * (size + gap) + size / 2} dy="0.35em" textAnchor="end" fontSize={10} fill={ink.secondary}>
                    {w}
                  </text>
                ) : null,
              )}
              {days.map((_, i) => {
                const { x, y } = pos(i);
                const lv = level(val(i));
                return (
                  <rect
                    key={i}
                    x={x}
                    y={y}
                    width={size}
                    height={size}
                    rx={2}
                    fill={lv < 0 ? ink.grid : seq(lv)}
                    stroke={hovered === i ? ink.primary : "none"}
                    strokeWidth={1.5}
                    onPointerEnter={() => setIndex(i)}
                  />
                );
              })}
              <g transform={`translate(${left}, ${top + 7 * (size + gap) + 8})`} aria-hidden>
                <text x={0} y={9} fontSize={10} fill={ink.secondary}>
                  Less
                </text>
                {[-1, 0, 1, 2, 3, 4].map((lv, k) => (
                  <rect key={lv} x={28 + k * 14} y={0} width={10} height={10} rx={2} fill={lv < 0 ? ink.grid : seq(lv)} />
                ))}
                <text x={28 + 6 * 14 + 4} y={9} fontSize={10} fill={ink.secondary}>
                  More · max {fmt(max)}/day
                </text>
              </g>
            </svg>
            {hovered != null && (
              <TooltipAt x={pos(hovered).x + size} y={pos(hovered).y} width={width}>
                <TipTitle>
                  {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][(days[hovered]!.start.getUTCDay() + 6) % 7]}, {formatDate(days[hovered]!.start)}
                </TipTitle>
                <TipRow label="Tokens" value={formatTokens(totalTokens(days[hovered]!.usage))} />
                <TipRow label="Cost" value={formatCost(days[hovered]!.cost, { currency, locale })} />
                <TipRow label="Requests" value={days[hovered]!.requests.toLocaleString("en-US")} />
              </TooltipAt>
            )}
          </>
        );
      }}
    </Frame>
  );
}
