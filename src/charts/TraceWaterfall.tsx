import * as React from "react";
import { formatCost, formatDuration, formatTokens } from "../core/format";
import { layoutTrace, type SpanKind, type TraceRow, type TraceSpan } from "../core/trace";
import type { PricingTable } from "../core/types";
import { textWidth } from "../internal/axes";
import { Empty, Frame, TipRow, TipTitle, type BaseChartProps, type LegendItem } from "../internal/Frame";
import { useIndexHover } from "../internal/hooks";
import { linearScale, niceTicks } from "../internal/scale";
import { TooltipAt } from "../internal/StackedColumns";
import { ink, series, status, TOKEN_KIND_LABEL } from "../internal/theme";
import { TOKEN_KINDS } from "../core/types";
import type { CurrencyProps } from "./common";

export interface TraceWaterfallProps extends BaseChartProps, CurrencyProps {
  /** The spans of one run: LLM calls, tool calls, sub-agents… (see `fromOtelTrace` for OpenTelemetry). */
  spans: TraceSpan[];
  /** Prices per 1M tokens for LLM spans without their own `cost`. */
  pricing?: PricingTable;
  /** Row height in px. Default 26. */
  rowHeight?: number;
  /** Mark the most expensive LLM call. Default true. */
  highlightMostExpensive?: boolean;
  /** Called when a row is clicked. */
  onSpanClick?: (span: TraceSpan) => void;
  /** Hide the stats line above the chart. */
  hideStats?: boolean;
}

export const SPAN_KIND_COLOR: Record<SpanKind, string> = {
  llm: series(0),
  tool: series(2),
  agent: series(6),
  retrieval: series(3),
  other: ink.other,
};
const KIND_LABEL: Record<SpanKind, string> = { llm: "LLM call", tool: "Tool call", agent: "Agent", retrieval: "Retrieval", other: "Other" };

/**
 * Waterfall of one agent run: every LLM call, tool call and sub-agent on a
 * timeline, with what each step cost. Answers "where did this $4 run go?".
 */
export function TraceWaterfall({
  spans,
  pricing,
  rowHeight = 26,
  highlightMostExpensive = true,
  onSpanClick,
  hideStats,
  currency,
  locale,
  ...rest
}: TraceWaterfallProps) {
  const layout = React.useMemo(() => layoutTrace(spans, pricing), [spans, pricing]);
  const rows = layout.rows;
  const fmt = (v: number) => formatCost(v, { currency, locale });
  const { index, setIndex, svgProps } = useIndexHover(rows.length);
  const priciest = highlightMostExpensive
    ? rows.reduce<TraceRow | undefined>((best, r) => (r.cost > 0 && (!best || r.cost > best.cost) ? r : best), undefined)
    : undefined;
  const kinds = [...new Set(rows.map((r) => r.kind))];
  const legend: LegendItem[] = (["agent", "llm", "tool", "retrieval", "other"] as SpanKind[])
    .filter((k) => kinds.includes(k))
    .map((k) => ({ label: KIND_LABEL[k], color: SPAN_KIND_COLOR[k] }));
  const axisH = 22;
  const height = axisH + rows.length * rowHeight + 4;

  const stats = hideStats ? null : (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 18px", fontSize: 13, color: ink.secondary, margin: "0 0 10px" }}>
      <Stat label="Duration" value={formatDuration(layout.durationMs)} />
      <Stat label="Cost" value={fmt(layout.cost)} />
      <Stat label="Tokens" value={formatTokens(layout.tokens)} />
      <Stat label="LLM calls" value={String(layout.llmCalls)} />
      {layout.toolCalls > 0 && <Stat label="Tool calls" value={String(layout.toolCalls)} />}
      {layout.errors > 0 && <Stat label="Errors" value={String(layout.errors)} color={status.critical} />}
    </div>
  );

  return (
    <Frame
      {...rest}
      header={stats}
      legend={legend}
      defaultAria="Agent run waterfall"
      table={{
        columns: ["Step", "Kind", "Start", "Duration", "Tokens", "Cost"],
        rows: rows.map((r) => [
          `${"  ".repeat(r.depth)}${r.span.name}`,
          KIND_LABEL[r.kind],
          `+${formatDuration(r.offsetMs)}`,
          formatDuration(r.durationMs),
          r.tokens ? formatTokens(r.tokens) : "—",
          r.cost ? fmt(r.cost) : "—",
        ]),
      }}
    >
      {(width) => {
        if (!rows.length) return <Empty width={width} height={120} message="No spans in this trace" />;
        const nameW = Math.min(width * 0.36, Math.max(120, ...rows.map((r) => r.depth * 12 + textWidth(r.span.name, 12) + 22)));
        const costW = Math.max(56, ...rows.map((r) => textWidth(r.totalCost ? fmt(r.totalCost) : "", 12))) + 12;
        const x0 = nameW + 8;
        const x1 = width - costW - 8;
        // exact domain (no empty tail), with round ticks inside it
        const x = linearScale([0, layout.durationMs || 1], [x0, x1], false);
        x.ticks = niceTicks(0, layout.durationMs || 1, Math.max(2, Math.floor((x1 - x0) / 90))).filter((t) => t <= (layout.durationMs || 1));
        const hovered = index;
        const h = rowHeight;
        const bh = Math.min(14, h - 10);
        return (
          <>
            <svg width={width} height={height} {...svgProps}>
              <g aria-hidden className="tc-x-axis">
                {x.ticks.map((t) => (
                  <g key={t}>
                    <line x1={x(t)} x2={x(t)} y1={axisH - 4} y2={height} stroke={t === 0 ? ink.axis : ink.grid} shapeRendering="crispEdges" />
                    <text x={x(t)} y={12} textAnchor="middle" fontSize={11} fill={ink.secondary} style={{ fontVariantNumeric: "tabular-nums" }}>
                      {t === 0 ? "0" : formatDuration(t)}
                    </text>
                  </g>
                ))}
              </g>
              {rows.map((r, i) => {
                const yTop = axisH + i * h;
                const yMid = yTop + h / 2;
                const bx = x(r.offsetMs);
                const bw = Math.max(2, x(r.offsetMs + r.durationMs) - bx);
                const failed = r.span.status && r.span.status !== "ok";
                const color = failed ? status.critical : SPAN_KIND_COLOR[r.kind];
                const ttft = r.span.ttftMs && r.durationMs ? Math.min(bw, (r.span.ttftMs / r.durationMs) * bw) : 0;
                const top = r === priciest;
                const name = truncate(r.span.name, nameW - r.depth * 12 - 18, 12);
                return (
                  <g
                    key={r.span.id + i}
                    opacity={hovered == null || hovered === i ? 1 : 0.55}
                    onPointerEnter={() => setIndex(i)}
                    onPointerMove={() => setIndex(i)}
                    onClick={onSpanClick ? () => onSpanClick(r.span) : undefined}
                    style={{ cursor: onSpanClick ? "pointer" : undefined }}
                  >
                    <rect x={0} y={yTop} width={width} height={h} fill={hovered === i ? ink.track : "transparent"} />
                    <circle cx={r.depth * 12 + 5} cy={yMid} r={4} fill={color} />
                    <text x={r.depth * 12 + 14} y={yMid} dy="0.35em" fontSize={12} fill={ink.primary} fontWeight={r.depth === 0 ? 600 : 400}>
                      <title>{r.span.name}</title>
                      {name}
                    </text>
                    {r.kind === "agent" || r.children > 0 ? (
                      // container spans: a thin bracket so children stay readable
                      <g>
                        <rect x={bx} y={yMid - 2} width={bw} height={4} rx={2} fill={color} opacity={0.55} />
                        <rect x={bx} y={yMid - 6} width={2} height={12} fill={color} />
                        <rect x={bx + bw - 2} y={yMid - 6} width={2} height={12} fill={color} />
                      </g>
                    ) : (
                      <g>
                        <rect x={bx} y={yMid - bh / 2} width={bw} height={bh} rx={3} fill={color} />
                        {ttft > 2 && <rect x={bx} y={yMid - bh / 2} width={ttft} height={bh} rx={3} fill={ink.surface} opacity={0.45} />}
                      </g>
                    )}
                    <text
                      x={width - 4}
                      y={yMid}
                      dy="0.35em"
                      textAnchor="end"
                      fontSize={12}
                      fill={top ? status.critical : r.cost ? ink.primary : ink.secondary}
                      fontWeight={top ? 600 : 400}
                      style={{ fontVariantNumeric: "tabular-nums" }}
                    >
                      {r.cost ? fmt(r.cost) : r.totalCost ? fmt(r.totalCost) : ""}
                      {top && <title>Most expensive step</title>}
                    </text>
                  </g>
                );
              })}
            </svg>
            {hovered != null && rows[hovered] && (
              <SpanTip
                r={rows[hovered]!}
                x={Math.min(x(rows[hovered]!.offsetMs), x1)}
                // below the row in the top half, above it in the bottom half
                y={hovered < rows.length / 2 ? axisH + (hovered + 1) * h + 6 : Math.max(0, axisH + hovered * h - tipHeight(rows[hovered]!))}
                width={width}
                fmt={fmt}
                top={rows[hovered] === priciest}
                total={layout.cost}
              />
            )}
          </>
        );
      }}
    </Frame>
  );
}

function tipHeight(r: TraceRow): number {
  const lines = 4 + (r.span.ttftMs != null ? 1 : 0) + (r.span.usage ? TOKEN_KINDS.filter((k) => r.span.usage![k] > 0).length : 0) + (r.cost > 0 ? 1 : 0) + (r.children > 0 ? 1 : 0) + (r.span.status && r.span.status !== "ok" ? 1 : 0);
  return lines * 18 + 22;
}

function SpanTip({ r, x, y, width, fmt, top, total }: { r: TraceRow; x: number; y: number; width: number; fmt: (v: number) => string; top: boolean; total: number }) {
  const s = r.span;
  return (
    <TooltipAt x={x} y={y} width={width}>
      <TipTitle>{s.name}</TipTitle>
      <TipRow color={SPAN_KIND_COLOR[r.kind]} label={KIND_LABEL[r.kind]} value={s.model ?? ""} />
      <TipRow label="Starts at" value={`+${formatDuration(r.offsetMs)}`} />
      <TipRow label="Duration" value={formatDuration(r.durationMs)} />
      {s.ttftMs != null && <TipRow label="Time to first token" value={formatDuration(s.ttftMs)} />}
      {s.usage &&
        TOKEN_KINDS.filter((k) => s.usage![k] > 0).map((k) => <TipRow key={k} label={TOKEN_KIND_LABEL[k]} value={formatTokens(s.usage![k])} />)}
      {r.cost > 0 && <TipRow label="Cost" value={`${fmt(r.cost)}${total ? ` (${Math.round((r.cost / total) * 100)}% of run)` : ""}`} />}
      {r.children > 0 && <TipRow label="Including sub-steps" value={`${fmt(r.totalCost)} · ${formatTokens(r.totalTokens)} tokens`} />}
      {s.status && s.status !== "ok" && <TipRow color={status.critical} label="Status" value={s.status} />}
      {top && <TipRow color={status.critical} label="Most expensive step" value="" />}
    </TooltipAt>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <span>
      {label} <b style={{ color: color ?? ink.primary, fontVariantNumeric: "tabular-nums" }}>{value}</b>
    </span>
  );
}

function truncate(s: string, maxPx: number, fontSize: number): string {
  if (textWidth(s, fontSize) <= maxPx) return s;
  let out = s;
  while (out.length > 1 && textWidth(out + "…", fontSize) > maxPx) out = out.slice(0, -1);
  return out + "…";
}
