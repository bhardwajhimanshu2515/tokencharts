import * as React from "react";
import { HoverBands, leftMarginFor, textWidth, XLabels, YGrid } from "./axes";
import { Empty, Frame, TipRow, TipTitle, useHidden, type BaseChartProps, type LegendItem } from "./Frame";
import { MarkerGlyph, markerTip, type Marker } from "./marks";
import { useIndexHover } from "./hooks";
import { linearScale, thinIndices } from "./scale";
import { linePath } from "./shapes";
import { TooltipAt } from "./StackedColumns";
import { ink } from "./theme";

export interface LineSeries {
  key: string;
  label: string;
  color: string;
  /** NaN = gap. */
  values: number[];
  dashed?: boolean;
}

export interface LinesProps extends BaseChartProps {
  categories: string[];
  axisLabels: string[];
  series: LineSeries[];
  format: (v: number) => string;
  axisFormat?: (v: number) => string;
  defaultAria: string;
  extraTip?: (i: number) => React.ReactNode;
  /** Horizontal reference line, e.g. an SLO. */
  reference?: { value: number; label: string };
  /** Spike flags and notes. */
  markers?: Marker[];
}

/** Multi-series line chart with a crosshair tooltip and end labels (≤ 4 series). */
export function Lines(props: LinesProps) {
  const height = props.height ?? 240;
  const n = props.categories.length;
  const { index, setIndex, svgProps } = useIndexHover(n);
  const [hidden, toggle] = useHidden(props.series.map((s) => s.key));
  const legend: LegendItem[] =
    props.series.length > 1 ? props.series.map((s) => ({ key: s.key, label: s.label, color: s.color, kind: s.dashed ? "dashed" : "line" })) : [];
  const p = { ...props, series: props.series.filter((s) => !hidden.has(s.key)) };
  const directLabels = p.series.length > 1 && p.series.length <= 4;

  return (
    <Frame
      {...p}
      legend={legend}
      hidden={hidden}
      onToggle={props.series.length > 1 ? toggle : undefined}
      defaultAria={p.defaultAria}
      table={{
        columns: ["Period", ...p.series.map((s) => s.label)],
        rows: p.categories.map((c, i) => [c, ...p.series.map((s) => (Number.isFinite(s.values[i]!) ? p.format(s.values[i]!) : "—"))]),
      }}
    >
      {(width) => {
        const all = p.series.flatMap((s) => s.values.filter(Number.isFinite));
        if (!n || !all.length) return <Empty width={width} height={height} />;
        const top = (p.markers ?? []).some((m) => m.kind === "note") ? 18 : 10;
        const y = linearScale([0, Math.max(...all, p.reference?.value ?? 0) || 1], [height - 24, top], true, 4);
        const fmtAxis = p.axisFormat ?? p.format;
        const left = leftMarginFor(y.ticks.map(fmtAxis));
        const endLabelW = directLabels ? Math.max(...p.series.map((s) => textWidth(s.label, 11))) + 14 : 0;
        const right = 10 + endLabelW;
        const step = n > 1 ? (width - left - right) / (n - 1) : 0;
        const x = (i: number) => (n > 1 ? left + i * step : (left + width - right) / 2);
        const labelIdx = thinIndices(n, Math.max(2, Math.floor((width - left - right) / 64)));
        const hovered = index;

        // end labels: place at last finite point, push apart to avoid overlap (min 14px)
        const ends = directLabels
          ? p.series
              .map((s) => {
                let li = s.values.length - 1;
                while (li >= 0 && !Number.isFinite(s.values[li]!)) li--;
                return { s, li, y: li >= 0 ? y(s.values[li]!) : NaN };
              })
              .filter((e) => e.li >= 0)
              .sort((a, b) => a.y - b.y)
          : [];
        for (let i = 1; i < ends.length; i++) if (ends[i]!.y - ends[i - 1]!.y < 14) ends[i]!.y = ends[i - 1]!.y + 14;

        return (
          <>
            <svg width={width} height={height} {...svgProps}>
              <YGrid y={y} x0={left} x1={width - right} format={fmtAxis} />
              {p.reference && (
                <g>
                  <line x1={left} x2={width - right} y1={y(p.reference.value)} y2={y(p.reference.value)} stroke={ink.primary} strokeDasharray="4 3" />
                  <text x={left + 4} y={y(p.reference.value) - 5} fontSize={11} fill={ink.secondary} stroke={ink.surface} strokeWidth={4} paintOrder="stroke" strokeLinejoin="round">
                    {p.reference.label}
                  </text>
                </g>
              )}
              {p.series.map((s) => (
                <path
                  key={s.key}
                  d={linePath(s.values.map((v, i) => [x(i), Number.isFinite(v) ? y(v) : NaN]))}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  strokeDasharray={s.dashed ? "5 4" : undefined}
                />
              ))}
              {ends.map((e) => (
                <g key={e.s.key}>
                  <circle cx={x(e.li)} cy={y(e.s.values[e.li]!)} r={4} fill={e.s.color} stroke={ink.surface} strokeWidth={2} />
                  <text x={x(e.li) + 10} y={e.y} dy="0.35em" fontSize={11} fill={ink.secondary}>
                    {e.s.label}
                  </text>
                </g>
              ))}
              {!directLabels &&
                p.series.length === 1 &&
                (() => {
                  const s = p.series[0]!;
                  let li = s.values.length - 1;
                  while (li >= 0 && !Number.isFinite(s.values[li]!)) li--;
                  if (li < 0) return null;
                  return <circle cx={x(li)} cy={y(s.values[li]!)} r={4} fill={s.color} stroke={ink.surface} strokeWidth={2} />;
                })()}
              {(p.markers ?? []).map((m, k) => {
                if (m.index < 0 || m.index >= n) return null;
                const tops = p.series.map((s) => s.values[m.index]!).filter(Number.isFinite);
                return <MarkerGlyph key={k} m={m} x={x(m.index)} yTop={tops.length ? y(Math.max(...tops)) : height - 24} height={height - 24} />;
              })}
              <XLabels items={labelIdx.map((i) => ({ x: x(i), label: p.axisLabels[i]! }))} y={height - 6} />
              {hovered != null && (
                <g aria-hidden>
                  <line x1={x(hovered)} x2={x(hovered)} y1={8} y2={height - 24} stroke={ink.axis} />
                  {p.series.map((s) =>
                    Number.isFinite(s.values[hovered]!) ? (
                      <circle key={s.key} cx={x(hovered)} cy={y(s.values[hovered]!)} r={4} fill={s.color} stroke={ink.surface} strokeWidth={2} />
                    ) : null,
                  )}
                </g>
              )}
              <HoverBands count={n} x={x} step={Math.max(step, 8)} top={0} height={height - 24} onHover={(i) => setIndex(i)} onLeave={() => setIndex(null)} />
            </svg>
            {hovered != null && (
              <TooltipAt x={x(hovered)} y={Math.min(...p.series.map((s) => (Number.isFinite(s.values[hovered]!) ? y(s.values[hovered]!) : height)))} width={width}>
                <TipTitle>{p.categories[hovered]}</TipTitle>
                {p.series.map((s) => (
                  <TipRow key={s.key} color={s.color} kind={s.dashed ? "dashed" : "line"} label={s.label} value={Number.isFinite(s.values[hovered]!) ? p.format(s.values[hovered]!) : "—"} />
                ))}
                {p.extraTip?.(hovered)}
                {(p.markers ?? [])
                  .filter((m) => m.index === hovered)
                  .map((m, k) => {
                    const t = markerTip(m);
                    return <TipRow key={k} color={t.color} label={t.label} value={t.value} />;
                  })}
              </TooltipAt>
            )}
          </>
        );
      }}
    </Frame>
  );
}
