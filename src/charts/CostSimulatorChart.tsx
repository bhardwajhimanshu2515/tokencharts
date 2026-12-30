import * as React from "react";
import { formatCost, formatPercent } from "../core/format";
import { simulateCost, type Scenario, type SimulationResult } from "../core/simulate";
import { textWidth } from "../internal/axes";
import { Empty, Frame, TipRow, TipTitle, type BaseChartProps } from "../internal/Frame";
import { useIndexHover } from "../internal/hooks";
import { linearScale } from "../internal/scale";
import { barPath } from "../internal/shapes";
import { TooltipAt } from "../internal/StackedColumns";
import { ink, series, status } from "../internal/theme";
import type { CurrencyProps, DataProps } from "./common";

export interface CostSimulatorChartProps extends BaseChartProps, DataProps, CurrencyProps {
  /** One bar per scenario, compared against what the traffic actually cost. */
  scenarios: Scenario[];
  /** Label of the baseline bar. Default "Current". */
  baselineLabel?: string;
  /** Hide the headline with the best saving. */
  hideHeadline?: boolean;
}

/**
 * "What if" cost: replays your real traffic under each scenario (switch models,
 * raise the cache hit rate, shorten outputs, new prices) and compares the bill.
 */
export function CostSimulatorChart({ data, pricing, scenarios, baselineLabel = "Current", hideHeadline, currency, locale, ...rest }: CostSimulatorChartProps) {
  const results = React.useMemo(() => scenarios.map((s, i) => ({ ...simulateCost(data, pricing, s), label: s.label ?? `Scenario ${i + 1}` })), [data, pricing, scenarios]);
  const baseline = results[0]?.baseline ?? simulateCost(data, pricing, {}).baseline;
  const fmt = (v: number) => formatCost(v, { currency, locale });
  const rows: Array<{ label: string; value: number; r?: SimulationResult }> = [{ label: baselineLabel, value: baseline }, ...results.map((r) => ({ label: r.label, value: r.simulated, r }))];
  const best = results.reduce<SimulationResult | undefined>((b, r) => (r.savings > 0 && (!b || r.savings > b.savings) ? r : b), undefined);
  const rowH = 34;
  const height = rest.height ?? rows.length * rowH + 4;
  const { index, setIndex, svgProps } = useIndexHover(rows.length);

  const headline =
    hideHeadline || !best ? null : (
      <div style={{ margin: "0 0 10px", fontSize: 13, color: ink.secondary }}>
        <span style={{ fontSize: 22, fontWeight: 600, color: "var(--tc-delta-good, #006c10)", marginRight: 8, fontVariantNumeric: "tabular-nums" }}>
          −{fmt(best.savings)}
        </span>
        {formatPercent(best.savingsRate)} with “{best.label}”
      </div>
    );

  return (
    <Frame
      {...rest}
      header={headline}
      defaultAria="Cost under different scenarios"
      table={{
        columns: ["Scenario", "Cost", "Change"],
        rows: rows.map((r) => [r.label, fmt(r.value), r.r ? `${r.r.savings >= 0 ? "−" : "+"}${fmt(Math.abs(r.r.savings))} (${formatPercent(-r.r.savingsRate)})` : "—"]),
      }}
    >
      {(width) => {
        if (!data.length) return <Empty width={width} height={80} />;
        const left = Math.min(width * 0.4, Math.max(80, ...rows.map((r) => textWidth(r.label, 12))) + 14);
        const valueLabel = (r: (typeof rows)[number]) => (r.r ? `${fmt(r.value)}  ${r.r.savings >= 0 ? "−" : "+"}${formatPercent(Math.abs(r.r.savingsRate))}` : fmt(r.value));
        const right = Math.max(...rows.map((r) => textWidth(valueLabel(r), 12))) + 16;
        const x = linearScale([0, Math.max(...rows.map((r) => r.value)) || 1], [left, width - right], false);
        const bh = 18;
        const hovered = index;
        return (
          <>
            <svg width={width} height={height} {...svgProps}>
              <line x1={x(baseline)} x2={x(baseline)} y1={0} y2={height} stroke={ink.primary} strokeDasharray="3 3" opacity={0.5} aria-hidden />
              {rows.map((r, i) => {
                const yMid = i * rowH + rowH / 2;
                const w = Math.max(r.value > 0 ? 2 : 0, x(r.value) - left);
                const color = !r.r ? ink.other : r.r.savings >= 0 ? series(0) : status.critical;
                return (
                  <g key={i} opacity={hovered == null || hovered === i ? 1 : 0.5} onPointerEnter={() => setIndex(i)} onPointerMove={() => setIndex(i)}>
                    <rect x={0} y={i * rowH} width={width} height={rowH} fill="transparent" />
                    <text x={left - 10} y={yMid} dy="0.35em" textAnchor="end" fontSize={12} fill={ink.primary} fontWeight={!r.r ? 600 : 400}>
                      {r.label.length > 40 ? r.label.slice(0, 39) + "…" : r.label}
                    </text>
                    <path d={barPath(left, yMid - bh / 2, w, bh, "right")} fill={color} />
                    <text x={left + w + 6} y={yMid} dy="0.35em" fontSize={12} fill={ink.primary} style={{ fontVariantNumeric: "tabular-nums" }}>
                      {fmt(r.value)}
                      {r.r && (
                        <tspan dx={8} fill={r.r.savings >= 0 ? "var(--tc-delta-good, #006c10)" : "var(--tc-delta-bad, #b42318)"} fontWeight={600}>
                          {r.r.savings >= 0 ? "−" : "+"}
                          {formatPercent(Math.abs(r.r.savingsRate))}
                        </tspan>
                      )}
                    </text>
                  </g>
                );
              })}
            </svg>
            {hovered != null && rows[hovered] && (
              <TooltipAt x={Math.min(x(rows[hovered]!.value), width - 60)} y={hovered * rowH} width={width}>
                <ScenarioTip row={rows[hovered]!} fmt={fmt} />
              </TooltipAt>
            )}
          </>
        );
      }}
    </Frame>
  );
}

function ScenarioTip({ row, fmt }: { row: { label: string; value: number; r?: SimulationResult }; fmt: (v: number) => string }) {
  if (!row.r) return (
    <>
      <TipTitle>{row.label}</TipTitle>
      <TipRow label="Actual spend" value={fmt(row.value)} />
    </>
  );
  const r = row.r;
  const moved = r.byModel.filter((m) => Math.abs(m.simulated - m.baseline) > 1e-9).slice(0, 6);
  return (
    <>
      <TipTitle>{r.label}</TipTitle>
      <TipRow label="Would cost" value={fmt(r.simulated)} />
      <TipRow label={r.savings >= 0 ? "Saves" : "Costs more"} value={`${fmt(Math.abs(r.savings))} (${formatPercent(Math.abs(r.savingsRate), 1)})`} />
      {moved.map((m) => (
        <TipRow key={m.model} label={m.model} value={`${fmt(m.baseline)} → ${fmt(m.simulated)}`} />
      ))}
      {r.missingPricing.length > 0 && <TipRow color={status.warning} label="No price for" value={r.missingPricing.join(", ")} />}
    </>
  );
}
