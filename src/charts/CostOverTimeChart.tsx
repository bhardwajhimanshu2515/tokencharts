import { bucketByTime, groupBy, keyOf, nextBucket, projectSpend, topGroups, toDate, type GroupKey } from "../core/aggregate";
import { recordCost } from "../core/cost";
import { formatCost } from "../core/format";
import { leftMarginFor, XLabels, YGrid, HoverBands } from "../internal/axes";
import { Empty, Frame, TipRow, TipTitle, type BaseChartProps, type LegendItem } from "../internal/Frame";
import { useIndexHover } from "../internal/hooks";
import { linearScale, thinIndices } from "../internal/scale";
import { areaPath, linePath } from "../internal/shapes";
import { StackedColumns, TooltipAt } from "../internal/StackedColumns";
import { colorScale, ink, series as seriesColor, status } from "../internal/theme";
import { axisTimeLabel, timeLabel, timeMarks, type CurrencyProps, type DataProps, type MarkProps, type TimeProps } from "./common";

export interface CostOverTimeChartProps extends BaseChartProps, DataProps, TimeProps, CurrencyProps, MarkProps {
  /** Split each bar by model (or a tag such as `"tag:team"`). Ignored when `cumulative`. */
  stackBy?: GroupKey;
  /** Max stacked groups before folding the rest into "Other" (max 8). */
  limit?: number;
  /** Pin colours to keys, e.g. `{ "gpt-4.1": "#257de0" }`. */
  colors?: Record<string, string>;
  /**
   * Show running (cumulative) spend as a line instead of spend per bucket.
   * Combine with `budget` and `periodEnd` to see the burn against a budget.
   */
  cumulative?: boolean;
  /** Budget for the period — drawn as a dashed reference line. */
  budget?: number;
  /** End of the billing period. With `cumulative`, draws a dashed straight-line forecast to this date. */
  periodEnd?: Date | string | number;
}

/**
 * Spend per time bucket (optionally stacked by model), or cumulative spend with a
 * budget line and an end-of-period forecast.
 */
export function CostOverTimeChart(props: CostOverTimeChartProps) {
  if (props.cumulative) return <CumulativeCost {...props} />;
  const {
    data, pricing, granularity = "day", start, end, stackBy, limit = 8, colors, currency, locale, formatTime, budget,
    annotations, spikes, previous, previousLabel, onRangeSelect, selectedRange, ...rest
  } = props;
  const fmt = (v: number) => formatCost(v, { currency, locale });
  const buckets = bucketByTime(data, { granularity, pricing, start, end });
  const marks = timeMarks(
    buckets.map((b) => b.start),
    granularity,
    { data, pricing, metric: "cost", format: fmt, start, end, annotations, spikes, previous, previousLabel, onRangeSelect, selectedRange,
      previousValues: (prev) => bucketByTime(prev, { granularity, pricing }).map((b) => b.cost) },
  );
  const categories = buckets.map((b) => (formatTime ? formatTime(b.start) : timeLabel(b.start, granularity)));
  const axisLabels = buckets.map((b) => (formatTime ? formatTime(b.start) : axisTimeLabel(b.start, granularity)));

  let series;
  if (stackBy) {
    const groups = topGroups(groupBy(data, stackBy, pricing), Math.min(8, limit));
    const keep = new Set(groups.map((g) => g.key));
    const color = colorScale(groups.map((g) => g.key), colors);
    const idx = new Map(buckets.map((b, i) => [b.start.getTime(), i]));
    const values: Record<string, number[]> = Object.fromEntries(groups.map((g) => [g.key, buckets.map(() => 0)]));
    for (const r of data) {
      const b = bucketByTime([r], { granularity, fill: false })[0];
      const i = b ? idx.get(b.start.getTime()) : undefined;
      if (i == null) continue;
      const k = keyOf(r, stackBy);
      const key = keep.has(k) ? k : "Other";
      values[key]![i]! += recordCost(r, pricing);
    }
    // stack in colour-slot order (alphabetical, "Other" last) so neighbours are always a validated colour pair
    const order = [...groups].sort((a, b) => (a.key === "Other" ? 1 : b.key === "Other" ? -1 : (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)));
    series = order.map((g) => ({ key: g.key, label: g.key, color: color(g.key), values: values[g.key]! }));
  } else {
    series = [{ key: "cost", label: "Cost", color: seriesColor(0), values: buckets.map((b) => b.cost) }];
  }

  return (
    <StackedColumns
      {...rest}
      defaultAria="Cost over time"
      categories={categories}
      axisLabels={axisLabels}
      series={series}
      format={fmt}
      axisFormat={(v) => formatCost(v, { currency, locale, compact: true }).replace(/\.00$/, "")}
      totalLabel="Total"
      reference={budget != null ? { value: budget, label: `Budget ${fmt(budget)}` } : undefined}
      extraTip={(i) => <TipRow label="Requests" value={buckets[i]!.requests.toLocaleString("en-US")} />}
      markers={marks.markers}
      overlay={marks.overlay}
      onRangeSelect={marks.onRangeSelect}
      selected={marks.selected}
    />
  );
}

function CumulativeCost(props: CostOverTimeChartProps) {
  const {
    data, pricing, granularity = "day", start, end, budget, periodEnd, currency, locale, formatTime,
    annotations: _a, spikes: _s, previous, previousLabel = "Previous period", onRangeSelect: _o, selectedRange: _r, stackBy: _b, limit: _l, colors: _c,
    ...rest
  } = props;
  const fmt = (v: number) => formatCost(v, { currency, locale });
  const height = rest.height ?? 260;
  const buckets = bucketByTime(data, { granularity, pricing, start, end });
  let run = 0;
  const cum = buckets.map((b) => (run += b.cost));
  let prevRun = 0;
  const prevCum = previous ? bucketByTime(previous, { granularity, pricing }).map((b) => (prevRun += b.cost)) : undefined;
  const lastStart = buckets[buckets.length - 1]?.start;
  const periodStart = buckets[0]?.start;
  const pEnd = periodEnd != null ? toDate(periodEnd) : undefined;
  const lastEnd = lastStart ? nextBucket(lastStart, granularity) : undefined;
  const proj =
    pEnd && periodStart && lastEnd && pEnd.getTime() > lastEnd.getTime() ? projectSpend(run, periodStart, pEnd, lastEnd) : undefined;
  const { index, setIndex, svgProps } = useIndexHover(buckets.length);

  const legend: LegendItem[] = [{ label: "Spend to date", color: seriesColor(0), kind: "line" }];
  if (proj) legend.push({ label: "Forecast", color: seriesColor(0), kind: "dashed" });
  if (prevCum) legend.push({ label: previousLabel, color: ink.secondary, kind: "dashed" });
  if (budget != null) legend.push({ label: "Budget", color: ink.primary, kind: "dashed" });

  return (
    <Frame
      {...rest}
      defaultAria="Cumulative spend"
      legend={legend}
      table={{
        columns: ["Period", "Spend", "Cumulative"],
        rows: buckets.map((b, i) => [timeLabel(b.start, granularity), fmt(b.cost), fmt(cum[i]!)]),
      }}
    >
      {(width) => {
        if (!buckets.length) return <Empty width={width} height={height} />;
        const t0 = periodStart!.getTime();
        const tEnd = Math.max(lastEnd!.getTime(), pEnd?.getTime() ?? 0);
        const prevShown = prevCum?.slice(0, Math.max(buckets.length, 0)) ?? [];
        const maxV = Math.max(run, proj?.projected ?? 0, budget ?? 0, ...prevShown);
        const y = linearScale([0, maxV || 1], [height - 24, 10], true, 4);
        const axisFmt = (v: number) => formatCost(v, { currency, locale }).replace(/\.00$/, "");
        const left = leftMarginFor(y.ticks.map(axisFmt));
        const right = 12;
        // x positions: each point sits at the END of its bucket (spend accumulated so far)
        const xs = (t: number) => left + ((t - t0) / (tEnd - t0 || 1)) * (width - left - right);
        const pts: Array<[number, number]> = [[xs(t0), y(0)], ...buckets.map((b, i) => [xs(nextBucket(b.start, granularity).getTime()), y(cum[i]!)] as [number, number])];
        const lastPt = pts[pts.length - 1]!;
        const over = budget != null && (proj ? proj.projected : run) > budget;
        const labelIdx = thinIndices(buckets.length, Math.max(2, Math.floor((width - left) / 70)));
        const hovered = index;
        const hx = hovered != null ? pts[hovered + 1]![0] : 0;
        const hy = hovered != null ? pts[hovered + 1]![1] : 0;
        return (
          <>
            <svg width={width} height={height} {...svgProps}>
              <YGrid y={y} x0={left} x1={width - right} format={axisFmt} />
              <path d={areaPath(pts, y(0))} fill={seriesColor(0)} opacity={0.1} />
              {prevShown.length > 0 && (
                <path
                  aria-hidden
                  d={linePath([[xs(t0), y(0)], ...prevShown.map((v, i) => [xs(nextBucket(buckets[i]!.start, granularity).getTime()), y(v)] as [number, number])])}
                  fill="none"
                  stroke={ink.secondary}
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                />
              )}
              <path d={linePath(pts)} fill="none" stroke={seriesColor(0)} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {proj && pEnd && (
                <path
                  d={linePath([lastPt, [xs(pEnd.getTime()), y(proj.projected)]])}
                  fill="none"
                  stroke={seriesColor(0)}
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  strokeLinecap="round"
                />
              )}
              {budget != null && (
                <g>
                  <line x1={left} x2={width - right} y1={y(budget)} y2={y(budget)} stroke={ink.primary} strokeDasharray="4 3" />
                  <text x={left + 4} y={y(budget) - 5} fontSize={11} fill={ink.secondary} stroke={ink.surface} strokeWidth={4} paintOrder="stroke" strokeLinejoin="round">
                    Budget {fmt(budget)}
                  </text>
                </g>
              )}
              <circle cx={lastPt[0]} cy={lastPt[1]} r={4} fill={seriesColor(0)} stroke={ink.surface} strokeWidth={2} />
              <text x={lastPt[0] - 8} y={lastPt[1] - 10} textAnchor="end" fontSize={12} fontWeight={600} fill={ink.primary}>
                {fmt(run)}
              </text>
              {proj && pEnd && (
                <g>
                  <circle cx={xs(pEnd.getTime())} cy={y(proj.projected)} r={4} fill={ink.surface} stroke={over ? status.critical : seriesColor(0)} strokeWidth={2} />
                  <text x={xs(pEnd.getTime()) - 8} y={y(proj.projected) - 10} textAnchor="end" fontSize={12} fill={ink.primary}>
                    {over ? "⚠ " : ""}Forecast {fmt(proj.projected)}
                  </text>
                </g>
              )}
              <XLabels
                items={labelIdx.map((i) => ({ x: xs(buckets[i]!.start.getTime()), label: formatTime ? formatTime(buckets[i]!.start) : axisTimeLabel(buckets[i]!.start, granularity) }))}
                y={height - 6}
              />
              {hovered != null && (
                <g aria-hidden>
                  <line x1={hx} x2={hx} y1={8} y2={height - 24} stroke={ink.axis} />
                  <circle cx={hx} cy={hy} r={4} fill={seriesColor(0)} stroke={ink.surface} strokeWidth={2} />
                </g>
              )}
              <HoverBands
                count={buckets.length}
                x={(i) => pts[i + 1]![0]}
                step={(pts[2]?.[0] ?? pts[1]![0] + 20) - pts[1]![0]}
                top={0}
                height={height - 24}
                onHover={(i) => setIndex(i)}
                onLeave={() => setIndex(null)}
              />
            </svg>
            {hovered != null && (
              <TooltipAt x={hx} y={hy} width={width}>
                <TipTitle>{timeLabel(buckets[hovered]!.start, granularity)}</TipTitle>
                <TipRow label="Spend this period" value={fmt(buckets[hovered]!.cost)} />
                <TipRow color={seriesColor(0)} kind="line" label="Spend to date" value={fmt(cum[hovered]!)} />
                {prevCum?.[hovered] != null && <TipRow color={ink.secondary} kind="dashed" label={previousLabel} value={fmt(prevCum[hovered]!)} />}
                {budget != null && <TipRow label="Budget used" value={`${Math.round((cum[hovered]! / budget) * 100)}%`} />}
              </TooltipAt>
            )}
          </>
        );
      }}
    </Frame>
  );
}

