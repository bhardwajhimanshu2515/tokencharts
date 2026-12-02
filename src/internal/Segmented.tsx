import * as React from "react";
import { textWidth } from "./axes";
import { onFill } from "./theme";

export interface Segment {
  key: string;
  label: string;
  value: number;
  color: string;
}

/**
 * A tall (28px) segmented bar: one whole split into parts, 2px surface gaps,
 * 4px corners, the share printed inside each block when it fits.
 */
export function SegmentedBar({
  segments,
  width,
  total,
  height = 28,
  labelFor,
  trackColor,
  onHover,
  hovered,
}: {
  segments: Segment[];
  width: number;
  /** Denominator; defaults to the sum (a full bar). Larger → unfilled track remains. */
  total?: number;
  height?: number;
  labelFor?: (s: Segment, share: number) => string;
  trackColor?: string;
  onHover?: (key: string | null) => void;
  hovered?: string | null;
}) {
  const sum = segments.reduce((a, s) => a + Math.max(0, s.value), 0);
  const denom = Math.max(total ?? sum, sum) || 1;
  const parts = segments.filter((s) => s.value > 0);
  const gaps = Math.max(0, parts.length - 1) * 2;
  const usable = Math.max(0, width - gaps - (total != null && total > sum ? 2 : 0));
  let x = 0;
  return (
    <svg width={width} height={height} style={{ display: "block", overflow: "visible" }} onPointerLeave={() => onHover?.(null)}>
      {trackColor && <rect x={0} y={0} width={width} height={height} rx={4} fill={trackColor} />}
      {parts.map((s) => {
        const w = (s.value / denom) * usable;
        const share = s.value / denom;
        const label = labelFor ? labelFor(s, share) : `${Math.round(share * 100)}%`;
        const fits = textWidth(label, 12) + 16 <= w;
        const el = (
          <g key={s.key} opacity={hovered == null || hovered === s.key ? 1 : 0.45} onPointerEnter={() => onHover?.(s.key)}>
            <rect x={x} y={0} width={Math.max(1, w)} height={height} rx={Math.min(4, w / 2)} fill={s.color} />
            {fits && (
              <text x={x + 8} y={height / 2} dy="0.35em" fontSize={12} fontWeight={600} fill={onFill(s.color)} style={{ fontVariantNumeric: "tabular-nums" }}>
                {label}
              </text>
            )}
          </g>
        );
        x += w + 2;
        return el;
      })}
    </svg>
  );
}

/** A single-value meter: a filled bar on a lighter track of the same hue. */
export function MeterBar({
  value,
  max,
  width,
  color,
  height = 10,
  markers = [],
}: {
  value: number;
  max: number;
  width: number;
  color: string;
  height?: number;
  /** Tick marks along the track, e.g. alert thresholds or a forecast. */
  markers?: Array<{ at: number; label?: string; dashed?: boolean; color?: string }>;
}) {
  const frac = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <svg width={width} height={height + (markers.some((m) => m.label) ? 16 : 6)} style={{ display: "block", overflow: "visible" }}>
      <rect x={0} y={0} width={width} height={height} rx={height / 2} fill={color} opacity={0.18} />
      {frac > 0 && <rect x={0} y={0} width={Math.max(height, frac * width)} height={height} rx={height / 2} fill={color} />}
      {markers.map((m, i) => {
        const mx = Math.min(1, Math.max(0, max > 0 ? m.at / max : 0)) * width;
        return (
          <g key={i}>
            <line
              x1={mx}
              x2={mx}
              y1={-3}
              y2={height + 3}
              stroke={m.color ?? "var(--tc-text-primary, #191919)"}
              strokeWidth={m.dashed ? 2 : 1}
              strokeDasharray={m.dashed ? "2 2" : undefined}
            />
            {m.label && (
              <text x={mx} y={height + 14} textAnchor={mx > width - 30 ? "end" : mx < 30 ? "start" : "middle"} fontSize={10} fill="var(--tc-text-secondary, #666666)">
                {m.label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function StatusIcon({ level }: { level: "good" | "warning" | "serious" | "critical" }) {
  const color = `var(--tc-status-${level}, ${{ good: "#0aac23", warning: "#fbb315", serious: "#f18a59", critical: "#dc3c3d" }[level]})`;
  return (
    <svg width={14} height={14} viewBox="0 0 14 14" aria-hidden style={{ flex: "none" }}>
      <circle cx={7} cy={7} r={7} fill={color} />
      {level === "good" ? (
        <path d="M4 7.2l2 2 4-4.4" stroke="#fff" strokeWidth={1.8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <>
          <rect x={6.1} y={3.2} width={1.8} height={4.8} rx={0.9} fill={level === "warning" ? "#0b0b0b" : "#fff"} />
          <circle cx={7} cy={10.2} r={1} fill={level === "warning" ? "#0b0b0b" : "#fff"} />
        </>
      )}
    </svg>
  );
}

export function levelFor(frac: number, warn = 0.75, serious = 0.9): "good" | "warning" | "serious" | "critical" {
  if (frac >= 1) return "critical";
  if (frac >= serious) return "serious";
  if (frac >= warn) return "warning";
  return "good";
}

export const LEVEL_LABEL = { good: "On track", warning: "Watch", serious: "Near limit", critical: "Over limit" } as const;

export function useHoverKey() {
  return React.useState<string | null>(null);
}
