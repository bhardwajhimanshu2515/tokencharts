import * as React from "react";
import { HoverBands, leftMarginFor, XLabels, YGrid } from "./axes";
import { Empty, Frame, TipRow, TipTitle, useHidden, type BaseChartProps, type LegendItem, type TableSpec } from "./Frame";
import { useIndexHover } from "./hooks";
import { MarkerGlyph, markerTip, SelectionBand, useBrush, type Marker, type Overlay } from "./marks";
import { bandScale, linearScale, thinIndices } from "./scale";
import { barPath, linePath } from "./shapes";
import { ink } from "./theme";

export interface StackSeries {
  key: string;
  label: string;
  color: string;
  values: number[];
}

export interface StackedColumnsProps extends BaseChartProps {
  categories: string[];
  axisLabels: string[];
  series: StackSeries[];
  format: (v: number) => string;
  axisFormat?: (v: number) => string;
  /** Extra tooltip rows for bucket i (after the series rows). */
  extraTip?: (i: number) => React.ReactNode;
  /** Total row label in the tooltip; null hides it. */
  totalLabel?: string | null;
  defaultAria: string;
  header?: React.ReactNode;
  /** Optional horizontal reference line (e.g. a daily budget). */
  reference?: { value: number; label: string };
  /** Spike flags and notes. */
  markers?: Marker[];
  /** Dashed comparison line, e.g. the previous period. */
  overlay?: Overlay;
  /** Drag (or press Enter on) buckets to select a range. Indices are inclusive. */
  onRangeSelect?: (i0: number, i1: number) => void;
  /** Highlight a range of buckets (inclusive indices); the rest are dimmed. */
  selected?: [number, number] | null;
}

export function StackedColumns(p: StackedColumnsProps) {
  const height = p.height ?? 260;
  const n = p.categories.length;
  const [hidden, toggle] = useHidden(p.series.map((s) => s.key));
  const shown = p.series.filter((s) => !hidden.has(s.key));
  const totals = p.categories.map((_, i) => shown.reduce((a, s) => a + (s.values[i] ?? 0), 0));
  const { index, setIndex, svgProps } = useIndexHover(n);
  const brush = useBrush(!!p.onRangeSelect, p.onRangeSelect);
  const legend: LegendItem[] = p.series.length > 1 ? p.series.map((s) => ({ key: s.key, label: s.label, color: s.color })) : [];
  if (p.overlay) legend.push({ label: p.overlay.label, color: ink.secondary, kind: "dashed", toggle: false });
  const table: TableSpec = {
    columns: ["Period", ...shown.map((s) => s.label), "Total", ...(p.overlay ? [p.overlay.label] : [])],
    rows: p.categories.map((c, i) => [
      c,
      ...shown.map((s) => p.format(s.values[i] ?? 0)),
      p.format(totals[i]!),
      ...(p.overlay ? [Number.isFinite(p.overlay.values[i]!) ? p.format(p.overlay.values[i]!) : "—"] : []),
    ]),
  };
  const markersAt = (i: number) => (p.markers ?? []).filter((m) => m.index === i);

  return (
    <Frame
      {...p}
      legend={legend}
      hidden={hidden}
      onToggle={p.series.length > 1 ? toggle : undefined}
      table={table}
      header={p.header}
      tooltip={null}
      defaultAria={p.defaultAria}
    >
      {(width) => {
        if (n === 0) return <Empty width={width} height={height} />;
        const overlayMax = p.overlay ? Math.max(0, ...p.overlay.values.filter(Number.isFinite)) : 0;
        const maxV = Math.max(...totals, p.reference?.value ?? 0, overlayMax, 0);
        const fmtAxis = p.axisFormat ?? p.format;
        const top = (p.markers ?? []).some((m) => m.kind === "note") ? 18 : 8;
        const y0 = linearScale([0, maxV || 1], [height - 24, top], true, 4);
        const left = leftMarginFor(y0.ticks.map(fmtAxis));
        const right = 8;
        const band = bandScale(n, [left, width - right], 0.25, 0.1);
        const bw = Math.min(24, band.bandwidth);
        const cx = (i: number) => band.x(i) + band.bandwidth / 2;
        const labelIdx = thinIndices(n, Math.max(2, Math.floor((width - left) / 64)));
        const hovered = index;
        const sel = brush.dragging ?? p.selected ?? null;
        const inSel = (i: number) => !sel || (i >= sel[0] && i <= sel[1]);
        const pad = (band.step - band.bandwidth) / 2;
        const tip =
          hovered != null ? (
            <div>
              <TipTitle>{p.categories[hovered]}</TipTitle>
              {[...shown].reverse().map((s) => (
                <TipRow key={s.key} color={s.color} label={s.label} value={p.format(s.values[hovered] ?? 0)} />
              ))}
              {p.totalLabel !== null && shown.length > 1 && <TipRow label={p.totalLabel ?? "Total"} value={p.format(totals[hovered]!)} />}
              {p.overlay && Number.isFinite(p.overlay.values[hovered]!) && (
                <TipRow color={ink.secondary} kind="dashed" label={p.overlay.label} value={p.format(p.overlay.values[hovered]!)} />
              )}
              {p.extraTip?.(hovered)}
              {markersAt(hovered).map((m, k) => {
                const t = markerTip(m);
                return <TipRow key={k} color={t.color} label={t.label} value={t.value} />;
              })}
            </div>
          ) : null;
        return (
          <>
            <svg
              width={width}
              height={height}
              {...svgProps}
              style={{ ...svgProps.style, cursor: p.onRangeSelect ? "crosshair" : undefined, touchAction: p.onRangeSelect ? "none" : undefined }}
              onPointerDown={(e) => {
                if (!p.onRangeSelect) return;
                (e.target as Element).releasePointerCapture?.(e.pointerId);
                brush.down(index);
              }}
              onPointerUp={() => brush.up()}
              onPointerLeave={() => {
                brush.cancel();
                setIndex(null);
              }}
              onKeyDown={(e) => {
                if (p.onRangeSelect && e.key === "Enter" && index != null) {
                  e.preventDefault();
                  p.onRangeSelect(index, index);
                  return;
                }
                svgProps.onKeyDown(e);
              }}
            >
              {sel && <SelectionBand x0={band.x(sel[0]) - pad} x1={band.x(sel[1]) + band.bandwidth + pad} height={height - 24} />}
              <YGrid y={y0} x0={left} x1={width - right} format={fmtAxis} />
              {p.categories.map((_, i) => {
                let acc = 0;
                const x = cx(i) - bw / 2;
                const visible = shown.filter((s) => (s.values[i] ?? 0) > 0);
                const dim = (hovered != null && hovered !== i) || !inSel(i);
                return (
                  <g key={i} opacity={dim ? 0.4 : 1}>
                    {shown.map((s) => {
                      const v = s.values[i] ?? 0;
                      if (v <= 0) return null;
                      const yTop = y0(acc + v);
                      const yBot = y0(acc);
                      acc += v;
                      const isTop = visible[visible.length - 1] === s;
                      // 2px surface gap between stacked segments (taken from the top of each lower segment)
                      const h = Math.max(0, yBot - yTop - (isTop ? 0 : 2));
                      const yy = isTop ? yTop : yTop + 2;
                      return <path key={s.key} d={barPath(x, yy, bw, h, "up", 4, isTop)} fill={s.color} />;
                    })}
                  </g>
                );
              })}
              {p.overlay && (
                <path
                  aria-hidden
                  d={linePath(p.overlay.values.map((v, i) => [cx(i), Number.isFinite(v) ? y0(v) : NaN]))}
                  fill="none"
                  stroke={ink.secondary}
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                  strokeLinejoin="round"
                />
              )}
              {p.reference && (
                <g aria-hidden>
                  <line
                    x1={left}
                    x2={width - right}
                    y1={y0(p.reference.value)}
                    y2={y0(p.reference.value)}
                    stroke={ink.primary}
                    strokeWidth={1}
                    strokeDasharray="4 3"
                  />
                  <text x={width - right} y={y0(p.reference.value) - 5} textAnchor="end" fontSize={11} fill={ink.secondary} stroke={ink.surface} strokeWidth={4} paintOrder="stroke" strokeLinejoin="round">
                    {p.reference.label}
                  </text>
                </g>
              )}
              {(p.markers ?? []).map((m, k) =>
                m.index >= 0 && m.index < n ? <MarkerGlyph key={k} m={m} x={cx(m.index)} yTop={y0(totals[m.index]!)} height={height - 24} /> : null,
              )}
              <XLabels items={labelIdx.map((i) => ({ x: cx(i), label: p.axisLabels[i]! }))} y={height - 6} />
              <HoverBands
                count={n}
                x={cx}
                step={band.step}
                top={0}
                height={height - 24}
                onHover={(i) => {
                  setIndex(i);
                  brush.move(i);
                }}
                onLeave={() => setIndex(null)}
              />
            </svg>
            {tip && hovered != null && (
              <TooltipAt x={cx(hovered)} y={y0(totals[hovered]!)} width={width}>
                {tip}
              </TooltipAt>
            )}
          </>
        );
      }}
    </Frame>
  );
}

/** Tooltip positioned in chart coordinates (used inside Frame children). */
export function TooltipAt({ x, y, width, children }: { x: number; y: number; width: number; children: React.ReactNode }) {
  const flip = x > width * 0.6;
  return (
    <div
      className="tc-tooltip"
      role="status"
      style={{
        position: "absolute",
        left: flip ? undefined : x + 14,
        right: flip ? width - x + 14 : undefined,
        top: Math.max(0, y - 12),
        pointerEvents: "none",
        background: "var(--tc-tooltip-bg, #ffffff)",
        color: ink.primary,
        border: "1px solid var(--tc-border, rgba(11,11,11,0.10))",
        boxShadow: "0 4px 16px rgba(0,0,0,0.10)",
        borderRadius: 8,
        padding: "8px 10px",
        fontSize: 12,
        lineHeight: 1.5,
        whiteSpace: "nowrap",
        zIndex: 10,
      }}
    >
      {children}
    </div>
  );
}
