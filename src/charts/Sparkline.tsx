import { linePath, areaPath } from "../internal/shapes";
import { ink, series } from "../internal/theme";

export interface SparklineProps {
  values: number[];
  width?: number;
  height?: number;
  /** Line colour. Defaults to a de-emphasised grey with the latest point in the accent colour. */
  color?: string;
  /** Fill the area under the line with a 10% wash. */
  area?: boolean;
  ariaLabel?: string;
  className?: string;
}

/** A tiny trend line for tables and stat tiles. */
export function Sparkline({ values, width = 96, height = 28, color, area = false, ariaLabel, className }: SparklineProps) {
  const vals = values.filter(Number.isFinite);
  if (vals.length < 2) return <svg width={width} height={height} className={className} aria-hidden />;
  const min = Math.min(...vals, 0);
  const max = Math.max(...vals);
  const pad = 4;
  const x = (i: number) => pad + (i / (values.length - 1)) * (width - pad * 2);
  const y = (v: number) => height - pad - ((v - min) / (max - min || 1)) * (height - pad * 2);
  const pts = values.map((v, i) => [x(i), Number.isFinite(v) ? y(v) : NaN] as [number, number]);
  const last = pts[pts.length - 1]!;
  const stroke = color ?? "var(--tc-spark, #9c9c9c)";
  return (
    <svg
      width={width}
      height={height}
      className={["tc-sparkline", className].filter(Boolean).join(" ")}
      role={ariaLabel ? "img" : undefined}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
      style={{ display: "block", overflow: "visible" }}
    >
      {area && <path d={areaPath(pts, height - pad)} fill={color ?? series(0)} opacity={0.1} />}
      <path d={linePath(pts)} fill="none" stroke={stroke} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      {Number.isFinite(last[1]) && <circle cx={last[0]} cy={last[1]} r={3} fill={color ?? series(0)} stroke={ink.surface} strokeWidth={1.5} />}
    </svg>
  );
}
