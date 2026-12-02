import * as React from "react";
import { projectSpend, summarize, toDate } from "../core/aggregate";
import { formatCost } from "../core/format";
import { Frame, type BaseChartProps } from "../internal/Frame";
import { LEVEL_LABEL, levelFor, MeterBar, StatusIcon } from "../internal/Segmented";
import { ink, series, status } from "../internal/theme";
import type { CurrencyProps, DataProps } from "./common";

export interface BudgetGaugeProps extends BaseChartProps, Partial<DataProps>, CurrencyProps {
  /** Budget for the period. */
  budget: number;
  /** Spend so far. Omit to sum `data`. */
  spent?: number;
  /** Billing period, used for the forecast marker. */
  periodStart?: Date | string | number;
  periodEnd?: Date | string | number;
  /** "Now" for the forecast. Defaults to the current time. */
  now?: Date | string | number;
  /** Alert thresholds as fractions of the budget. Default [0.5, 0.75, 0.9] (LiteLLM-style). */
  thresholds?: number[];
  /** Label above the figure. */
  label?: string;
}

/**
 * Spend against a budget: a big number, a meter whose colour carries severity, tick
 * marks at your alert thresholds and a dashed marker for the end-of-period forecast.
 */
export function BudgetGauge({
  budget,
  spent,
  data,
  pricing,
  periodStart,
  periodEnd,
  now,
  thresholds = [0.5, 0.75, 0.9],
  label = "Spend this period",
  currency,
  locale,
  ...rest
}: BudgetGaugeProps) {
  const value = React.useMemo(() => spent ?? summarize(data ?? [], pricing).cost, [spent, data, pricing]);
  const proj = periodStart != null && periodEnd != null ? projectSpend(value, periodStart, periodEnd, now ?? Date.now()) : undefined;
  const fmt = (v: number) => formatCost(v, { currency, locale });
  const frac = budget > 0 ? value / budget : 0;
  const projFrac = proj && budget > 0 ? proj.projected / budget : undefined;
  const level = levelFor(frac, thresholds[1], thresholds[2]);
  const fill = level === "good" ? series(0) : status[level];
  const forecastLevel = projFrac != null ? levelFor(projFrac, thresholds[1], thresholds[2]) : undefined;
  const daysLeft = proj && periodEnd != null ? Math.max(0, Math.ceil((toDate(periodEnd).getTime() - toDate(now ?? Date.now()).getTime()) / 86_400_000)) : undefined;

  return (
    <Frame
      {...rest}
      defaultAria={`${label}: ${fmt(value)} of ${fmt(budget)} budget (${Math.round(frac * 100)}%)`}
      table={{
        columns: ["Spent", "Budget", "Used", ...(proj ? ["Forecast"] : [])],
        rows: [[fmt(value), fmt(budget), `${Math.round(frac * 100)}%`, ...(proj ? [fmt(proj.projected)] : [])]],
      }}
    >
      {(width) => (
        <div>
          <div style={{ fontSize: 12, color: ink.secondary }}>{label}</div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap", margin: "2px 0 10px" }}>
            <span style={{ fontSize: 34, fontWeight: 600, letterSpacing: "-0.01em" }}>{fmt(value)}</span>
            <span style={{ fontSize: 13, color: ink.secondary }}>of {fmt(budget)}</span>
            <span style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12 }}>
              <StatusIcon level={level} />
              {Math.round(frac * 100)}% · {LEVEL_LABEL[level]}
            </span>
          </div>
          <MeterBar
            value={value}
            max={Math.max(budget, proj?.projected ?? 0, value)}
            width={width}
            color={fill}
            height={12}
            markers={[
              ...thresholds.map((t) => ({ at: t * budget, label: `${Math.round(t * 100)}%` })),
              ...(Math.max(proj?.projected ?? 0, value) > budget ? [{ at: budget, label: "100%" }] : []),
              ...(proj && proj.elapsed < 1 ? [{ at: proj.projected, dashed: true, color: forecastLevel && forecastLevel !== "good" ? status[forecastLevel] : ink.primary }] : []),
            ]}
          />
          {proj && proj.elapsed < 1 && (
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: ink.secondary, marginTop: 6 }}>
              {forecastLevel && forecastLevel !== "good" && <StatusIcon level={forecastLevel} />}
              <span>
                Forecast <b style={{ color: ink.primary }}>{fmt(proj.projected)}</b> by period end
                {daysLeft != null ? ` · ${daysLeft} day${daysLeft === 1 ? "" : "s"} left` : ""} · {fmt(proj.dailyRate)}/day
              </span>
            </div>
          )}
        </div>
      )}
    </Frame>
  );
}
