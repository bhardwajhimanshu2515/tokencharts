import * as React from "react";
import { FONT, ink } from "./theme";

/** Props every chart accepts. */
export interface BaseChartProps {
  /** Fixed width in px. Omit to fill the parent (measured with ResizeObserver). */
  width?: number;
  height?: number;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  /** Accessible description; defaults to the title. */
  ariaLabel?: string;
  /** Hide the legend row. */
  hideLegend?: boolean;
}

export const DEFAULT_WIDTH = 640;

export function useWidth(fixed?: number): [React.RefObject<HTMLDivElement>, number] {
  const ref = React.useRef<HTMLDivElement>(null);
  const [w, setW] = React.useState<number>(fixed ?? DEFAULT_WIDTH);
  const useIso = typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;
  useIso(() => {
    if (fixed != null || !ref.current || typeof ResizeObserver === "undefined") return;
    const el = ref.current;
    const measure = () => {
      const cw = Math.floor(el.clientWidth);
      if (cw > 0) setW(cw);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fixed]);
  return [ref, fixed ?? w];
}

export interface LegendItem {
  label: string;
  color: string;
  /** "swatch" (default) for fills, "line" for line series, "dashed" for projections/limits. */
  kind?: "swatch" | "line" | "dashed";
  /** Stable id for toggling (defaults to the label). */
  key?: string;
  /** Set false for items that can't be hidden (reference lines). */
  toggle?: boolean;
}

export interface TooltipState {
  x: number;
  y: number;
  content: React.ReactNode;
}

export interface TableSpec {
  columns: string[];
  rows: Array<Array<string | number>>;
}

interface FrameProps extends BaseChartProps {
  legend?: LegendItem[];
  table?: TableSpec;
  tooltip?: TooltipState | null;
  children: (width: number) => React.ReactNode;
  defaultAria: string;
  /** Extra content rendered above the plot (e.g. a hero figure). */
  header?: React.ReactNode;
  /** Clickable legend: hidden keys and the toggle handler. */
  hidden?: ReadonlySet<string>;
  onToggle?: (key: string) => void;
}

const srOnly: React.CSSProperties = {
  position: "absolute",
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: "hidden",
  clip: "rect(0,0,0,0)",
  whiteSpace: "nowrap",
  border: 0,
};

export function Frame(props: FrameProps) {
  const [ref, width] = useWidth(props.width);
  const id = React.useId();
  const label = props.ariaLabel ?? (typeof props.title === "string" ? props.title : props.defaultAria);
  return (
    <figure
      ref={ref as React.RefObject<HTMLElement> as React.RefObject<HTMLDivElement>}
      className={["tc-chart", props.className].filter(Boolean).join(" ")}
      style={{
        position: "relative",
        margin: 0,
        fontFamily: `var(--tc-font, ${FONT})`,
        color: ink.primary,
        width: props.width ?? "100%",
        // let grid/flex parents shrink us; the measured width then follows the parent
        minWidth: 0,
        maxWidth: props.width == null ? "100%" : undefined,
        ...props.style,
      }}
      aria-labelledby={props.title ? `${id}-t` : undefined}
    >
      {(props.title || props.subtitle) && (
        <figcaption style={{ marginBottom: 8 }}>
          {props.title && (
            <div id={`${id}-t`} style={{ fontSize: 15, fontWeight: 600, lineHeight: 1.3 }}>
              {props.title}
            </div>
          )}
          {props.subtitle && <div style={{ fontSize: 13, color: ink.secondary, marginTop: 2 }}>{props.subtitle}</div>}
        </figcaption>
      )}
      {props.header}
      {!props.hideLegend && props.legend && props.legend.length > 0 && <Legend items={props.legend} hidden={props.hidden} onToggle={props.onToggle} />}
      <div role="img" aria-label={label} aria-describedby={props.table ? `${id}-d` : undefined} style={{ position: "relative" }}>
        {props.children(width)}
        {props.tooltip && <Tooltip {...props.tooltip} width={width} />}
      </div>
      {props.table && (
        <div style={srOnly}>
        <table id={`${id}-d`}>
          <thead>
            <tr>
              {props.table.columns.map((c) => (
                <th key={c} scope="col">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {props.table.rows.map((r, i) => (
              <tr key={i}>
                {r.map((c, j) => (
                  <td key={j}>{c}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
    </figure>
  );
}

export function Legend({ items, hidden, onToggle }: { items: LegendItem[]; hidden?: ReadonlySet<string>; onToggle?: (key: string) => void }) {
  return (
    <ul
      className="tc-legend"
      style={{ display: "flex", flexWrap: "wrap", gap: "4px 14px", listStyle: "none", padding: 0, margin: "0 0 8px", fontSize: 12, color: ink.secondary }}
    >
      {items.map((it) => {
        const key = it.key ?? it.label;
        const off = hidden?.has(key) ?? false;
        const body = (
          <>
            <Key color={off ? ink.axis : it.color} kind={it.kind} />
            <span style={{ textDecoration: off ? "line-through" : undefined }}>{it.label}</span>
          </>
        );
        return (
          <li key={key} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            {onToggle && it.toggle !== false ? (
              <button
                type="button"
                className="tc-legend-toggle"
                aria-pressed={!off}
                title={off ? `Show ${it.label}` : `Hide ${it.label}`}
                onClick={() => onToggle(key)}
                style={{ all: "unset", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6, opacity: off ? 0.6 : 1 }}
              >
                {body}
              </button>
            ) : (
              body
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Hidden-series state for clickable legends; never hides the last visible series. */
export function useHidden(keys: string[]): [Set<string>, (key: string) => void] {
  const [hidden, setHidden] = React.useState<Set<string>>(() => new Set());
  const toggle = React.useCallback(
    (key: string) =>
      setHidden((h) => {
        const next = new Set(h);
        if (next.has(key)) next.delete(key);
        else if (keys.filter((k) => !next.has(k)).length > 1) next.add(key);
        return next;
      }),
    [keys.join("\u0000")],
  );
  return [hidden, toggle];
}

export function Key({ color, kind = "swatch" }: { color: string; kind?: LegendItem["kind"] }) {
  if (kind === "swatch") return <span aria-hidden style={{ width: 10, height: 10, borderRadius: 3, background: color, display: "inline-block", flex: "none" }} />;
  return (
    <svg aria-hidden width={16} height={10} style={{ flex: "none" }}>
      <line x1={1} x2={15} y1={5} y2={5} stroke={color} strokeWidth={2} strokeLinecap="round" strokeDasharray={kind === "dashed" ? "3 3" : undefined} />
    </svg>
  );
}

function Tooltip({ x, y, content, width }: TooltipState & { width: number }) {
  const flip = x > width * 0.6;
  return (
    <div
      className="tc-tooltip"
      role="status"
      style={{
        position: "absolute",
        left: flip ? undefined : x + 12,
        right: flip ? width - x + 12 : undefined,
        top: Math.max(0, y - 8),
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
      {content}
    </div>
  );
}

/** One row inside a tooltip: colour key, label, right-aligned value. */
export function TipRow({ color, label, value, kind }: { color?: string; label: React.ReactNode; value: React.ReactNode; kind?: LegendItem["kind"] }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      {color && <Key color={color} kind={kind} />}
      <span style={{ color: ink.secondary }}>{label}</span>
      <span style={{ marginLeft: "auto", paddingLeft: 12, fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>{value}</span>
    </div>
  );
}

export function TipTitle({ children }: { children: React.ReactNode }) {
  return <div style={{ fontWeight: 600, marginBottom: 4 }}>{children}</div>;
}

/** Empty state shown when a chart has no data. */
export function Empty({ width, height, message = "No usage in this range" }: { width: number; height: number; message?: string }) {
  return (
    <svg width={width} height={height} style={{ display: "block" }}>
      <text x={width / 2} y={height / 2} textAnchor="middle" fontSize={13} fill={ink.secondary}>
        {message}
      </text>
    </svg>
  );
}
