import type * as React from "react";
import type { Granularity } from "../core/aggregate";
import type { UsageRecord } from "../core/types";
import { FONT } from "../internal/theme";
import { BudgetGauge } from "./BudgetGauge";
import { CacheEfficiencyChart } from "./CacheEfficiencyChart";
import { CostByModelChart } from "./CostByModelChart";
import { CostOverTimeChart } from "./CostOverTimeChart";
import { LatencyChart } from "./LatencyChart";
import { TokenBreakdownChart } from "./TokenBreakdownChart";
import { TokenUsageChart } from "./TokenUsageChart";
import { UsageSummary } from "./UsageSummary";
import type { CurrencyProps, DataProps } from "./common";

export interface UsageDashboardProps extends DataProps, CurrencyProps {
  previous?: UsageRecord[];
  granularity?: Granularity;
  /** Adds a budget gauge. */
  budget?: { amount: number; periodStart: Date | string | number; periodEnd: Date | string | number; now?: Date | string | number };
  className?: string;
  style?: React.CSSProperties;
}

const card: React.CSSProperties = {
  border: "1px solid var(--tc-border, rgba(11,11,11,0.10))",
  borderRadius: 12,
  padding: 16,
  background: "var(--tc-surface, #ffffff)",
  minWidth: 0,
};

/**
 * A ready-made usage page: KPI tiles, spend, tokens, cost by model, token
 * breakdown, cache efficiency and latency. Every panel is also exported on its own.
 */
export function UsageDashboard({ data, pricing, previous, granularity = "day", budget, currency, locale, className, style }: UsageDashboardProps) {
  const c = { currency, locale };
  const hasLatency = data.some((r) => typeof r.latencyMs === "number");
  const hasCache = data.some((r) => r.usage.cachedInput > 0 || r.usage.cacheWrite > 0);
  return (
    <div className={["tc-dashboard", className].filter(Boolean).join(" ")} style={{ display: "grid", gap: 16, fontFamily: `var(--tc-font, ${FONT})`, ...style }}>
      <UsageSummary data={data} pricing={pricing} previous={previous} {...c} metrics={["cost", "tokens", "requests", "avgCostPerRequest"]} />
      {budget && (
        <div style={card}>
          <BudgetGauge data={data} pricing={pricing} budget={budget.amount} periodStart={budget.periodStart} periodEnd={budget.periodEnd} now={budget.now} {...c} />
        </div>
      )}
      <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(min(360px, 100%), 1fr))", alignItems: "start" }}>
        <div style={card}>
          <CostOverTimeChart title="Spend" data={data} pricing={pricing} granularity={granularity} stackBy="model" {...c} />
        </div>
        <div style={card}>
          <TokenUsageChart title="Tokens" data={data} granularity={granularity} />
        </div>
        <div style={card}>
          <CostByModelChart title="Cost by model" data={data} pricing={pricing} {...c} />
        </div>
        <div style={card}>
          <TokenBreakdownChart title="Where tokens and money go" data={data} pricing={pricing} {...c} />
        </div>
        {hasCache && (
          <div style={card}>
            <CacheEfficiencyChart title="Prompt caching" data={data} pricing={pricing} granularity={granularity} {...c} />
          </div>
        )}
        {hasLatency && (
          <div style={card}>
            <LatencyChart title="Latency" data={data} granularity={granularity} />
          </div>
        )}
      </div>
    </div>
  );
}
