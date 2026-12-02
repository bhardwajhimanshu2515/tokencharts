import * as React from "react";
import type { Scale } from "./scale";
import { ink } from "./theme";

export interface Margin {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Horizontal gridlines + y tick labels (hairline, recessive). */
export function YGrid({ y, x0, x1, format }: { y: Scale; x0: number; x1: number; format: (v: number) => string }) {
  return (
    <g className="tc-y-axis" aria-hidden>
      {y.ticks.map((t) => (
        <g key={t}>
          <line x1={x0} x2={x1} y1={y(t)} y2={y(t)} stroke={t === 0 ? ink.axis : ink.grid} strokeWidth={1} shapeRendering="crispEdges" />
          <text x={x0 - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill={ink.secondary} style={{ fontVariantNumeric: "tabular-nums" }}>
            {format(t)}
          </text>
        </g>
      ))}
    </g>
  );
}

/** Vertical gridlines + x tick labels for a numeric x scale. */
export function XGrid({ x, y0, y1, format }: { x: Scale; y0: number; y1: number; format: (v: number) => string }) {
  return (
    <g className="tc-x-axis" aria-hidden>
      {x.ticks.map((t) => (
        <g key={t}>
          <line y1={y0} y2={y1} x1={x(t)} x2={x(t)} stroke={t === 0 ? ink.axis : ink.grid} strokeWidth={1} shapeRendering="crispEdges" />
          <text x={x(t)} y={y1 + 16} textAnchor="middle" fontSize={11} fill={ink.secondary} style={{ fontVariantNumeric: "tabular-nums" }}>
            {format(t)}
          </text>
        </g>
      ))}
    </g>
  );
}

/** Category / time labels along the bottom. */
export function XLabels({ items, y }: { items: Array<{ x: number; label: string }>; y: number }) {
  return (
    <g className="tc-x-axis" aria-hidden>
      {items.map((it, i) => (
        <text key={i} x={it.x} y={y} textAnchor="middle" fontSize={11} fill={ink.secondary}>
          {it.label}
        </text>
      ))}
    </g>
  );
}

/** Estimated text width for an 11–12px system font (no DOM needed, SSR-safe). */
export function textWidth(s: string, fontSize = 11): number {
  let w = 0;
  for (const ch of s) w += /[A-Z0-9$%]/.test(ch) ? 0.62 : /[ .,:;'|il1]/.test(ch) ? 0.3 : 0.54;
  return w * fontSize;
}

export function leftMarginFor(labels: string[], fontSize = 11, min = 32): number {
  return Math.max(min, Math.ceil(Math.max(0, ...labels.map((l) => textWidth(l, fontSize)))) + 12);
}

/** A transparent rect that turns pointer position into an index. */
export function HoverBands({
  count,
  x,
  step,
  top,
  height,
  onHover,
  onLeave,
}: {
  count: number;
  x: (i: number) => number;
  step: number;
  top: number;
  height: number;
  onHover: (i: number, evt: React.PointerEvent | React.FocusEvent) => void;
  onLeave: () => void;
}) {
  return (
    <g className="tc-hover" onPointerLeave={onLeave}>
      {Array.from({ length: count }, (_, i) => (
        <rect
          key={i}
          x={x(i) - step / 2}
          y={top}
          width={step}
          height={height}
          fill="transparent"
          tabIndex={-1}
          onPointerMove={(e) => onHover(i, e)}
          onPointerEnter={(e) => onHover(i, e)}
        />
      ))}
    </g>
  );
}
