import * as React from "react";
import { ink, status } from "./theme";

/** A flag on one bucket: a detected spike or a user annotation (deploy, prompt change…). */
export interface Marker {
  index: number;
  label: string;
  /** Extra tooltip line. */
  detail?: string;
  kind: "spike" | "note";
  color?: string;
}

/** A dashed comparison line drawn over the chart (e.g. the previous period). */
export interface Overlay {
  label: string;
  values: number[];
}

/** Drag-to-select state shared by time charts. */
export function useBrush(enabled: boolean, onSelect?: (i0: number, i1: number) => void) {
  const [anchor, setAnchor] = React.useState<number | null>(null);
  const [cur, setCur] = React.useState<number | null>(null);
  const down = (i: number | null) => {
    if (!enabled || i == null) return;
    setAnchor(i);
    setCur(i);
  };
  const move = (i: number | null) => {
    if (anchor != null && i != null) setCur(i);
  };
  const up = () => {
    if (anchor != null && cur != null) onSelect?.(Math.min(anchor, cur), Math.max(anchor, cur));
    setAnchor(null);
    setCur(null);
  };
  const dragging: [number, number] | null = anchor != null && cur != null ? [Math.min(anchor, cur), Math.max(anchor, cur)] : null;
  return { dragging, down, move, up, cancel: () => (setAnchor(null), setCur(null)) };
}

/** Shaded band behind selected buckets. */
export function SelectionBand({ x0, x1, height }: { x0: number; x1: number; height: number }) {
  return <rect aria-hidden x={x0} y={0} width={Math.max(0, x1 - x0)} height={height} fill={ink.primary} opacity={0.07} rx={4} />;
}

/** Spike flag (small triangle above a bar) or note (dashed vertical rule with a label). */
export function MarkerGlyph({ m, x, yTop, height }: { m: Marker; x: number; yTop: number; height: number }) {
  if (m.kind === "spike") {
    const c = m.color ?? status.critical;
    const y = Math.max(8, yTop - 7);
    return (
      <g aria-hidden className="tc-spike">
        <path d={`M${x - 5},${y - 6}L${x + 5},${y - 6}L${x},${y}Z`} fill={c} />
      </g>
    );
  }
  const c = m.color ?? ink.secondary;
  return (
    <g aria-hidden className="tc-note">
      <line x1={x} x2={x} y1={14} y2={height} stroke={c} strokeDasharray="2 3" />
      <text x={x + 4} y={10} fontSize={10} fill={c} stroke={ink.surface} strokeWidth={3} paintOrder="stroke" strokeLinejoin="round">
        {m.label.length > 22 ? m.label.slice(0, 21) + "…" : m.label}
      </text>
    </g>
  );
}

export function markerTip(m: Marker): { label: string; value: string; color: string } {
  return { label: m.kind === "spike" ? "⚠ Spike" : "Note", value: m.detail ? `${m.label} · ${m.detail}` : m.label, color: m.color ?? (m.kind === "spike" ? status.critical : ink.secondary) };
}
