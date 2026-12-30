import * as React from "react";
import { filterRange, toDate, type Granularity } from "../core/aggregate";
import { previousRange } from "../core/compare";
import { formatDate } from "../core/format";
import type { UsageRecord } from "../core/types";
import { FONT, ink } from "../internal/theme";
import { BudgetGauge } from "./BudgetGauge";
import { CacheEfficiencyChart } from "./CacheEfficiencyChart";
import { CostByModelChart } from "./CostByModelChart";
import { CostOverTimeChart } from "./CostOverTimeChart";
import { LatencyChart } from "./LatencyChart";
import { TokenBreakdownChart } from "./TokenBreakdownChart";
import { TokenUsageChart } from "./TokenUsageChart";
import { UsageSummary } from "./UsageSummary";
import { WasteChart } from "./WasteChart";
import type { Annotation, CurrencyProps, DataProps } from "./common";

/** What the dashboard is zoomed and filtered to. `end` is exclusive. */
export interface DashboardFilter {
  range?: { start: Date; end: Date } | null;
  model?: string | null;
}

export interface UsageDashboardProps extends DataProps, CurrencyProps {
  previous?: UsageRecord[];
  granularity?: Granularity;
  /** Adds a budget gauge. */
  budget?: { amount: number; periodStart: Date | string | number; periodEnd: Date | string | number; now?: Date | string | number };
  /**
   * Linked charts: drag across a time chart to zoom every panel to that range,
   * click a model to filter by it, click a legend item to hide a series. Default true.
   */
  interactive?: boolean;
  /** Controlled filter (omit to let the dashboard manage it). */
  filter?: DashboardFilter;
  onFilterChange?: (filter: DashboardFilter) => void;
  /** Notes on the time charts (deploys, prompt changes…). */
  annotations?: Annotation[];
  /** Flag unusual spend spikes on the spend chart. Default true. */
  spikes?: boolean;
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
 * breakdown, cache efficiency, latency and wasted spend. The panels are linked:
 * drag across a time chart to zoom, click a model to filter. Every panel is also
 * exported on its own.
 */
export function UsageDashboard({
  data,
  pricing,
  previous,
  granularity = "day",
  budget,
  interactive = true,
  filter: controlled,
  onFilterChange,
  annotations,
  spikes = true,
  currency,
  locale,
  className,
  style,
}: UsageDashboardProps) {
  const c = { currency, locale };
  const [own, setOwn] = React.useState<DashboardFilter>({});
  const filter = controlled ?? own;
  const setFilter = (f: DashboardFilter) => {
    if (!controlled) setOwn(f);
    onFilterChange?.(f);
  };
  const range = filter.range ?? undefined;
  const model = filter.model ?? undefined;

  const byModel = React.useMemo(() => (model ? data.filter((r) => r.model === model) : data), [data, model]);
  const scoped = React.useMemo(() => (range ? filterRange(byModel, range) : byModel), [byModel, range]);
  const inRange = React.useMemo(() => (range ? filterRange(data, range) : data), [data, range]);
  // when zoomed, compare against the same-length window just before it
  const prevScoped = React.useMemo(() => {
    if (!range) return model && previous ? previous.filter((r) => r.model === model) : previous;
    const pr = previousRange(range.start, range.end);
    const pool = filterRange(previous ? [...previous, ...data] : data, pr);
    return model ? pool.filter((r) => r.model === model) : pool;
  }, [range, model, previous, data]);

  const hasLatency = scoped.some((r) => typeof r.latencyMs === "number");
  const hasCache = scoped.some((r) => r.usage.cachedInput > 0 || r.usage.cacheWrite > 0);
  const hasWaste = data.some((r) => r.status && r.status !== "ok");
  const onRange = interactive ? (r: { start: Date; end: Date }) => setFilter({ ...filter, range: r }) : undefined;
  const onModel = interactive ? (k: string) => setFilter({ ...filter, model: k === model ? null : k }) : undefined;
  const active = !!(range || model);

  return (
    <div className={["tc-dashboard", className].filter(Boolean).join(" ")} style={{ display: "grid", gap: 16, fontFamily: `var(--tc-font, ${FONT})`, ...style }}>
      {interactive && (
        <FilterBar
          range={range}
          model={model}
          granularity={granularity}
          onClearRange={() => setFilter({ ...filter, range: null })}
          onClearModel={() => setFilter({ ...filter, model: null })}
          onClear={() => setFilter({ range: null, model: null })}
          active={active}
        />
      )}
      <UsageSummary
        data={scoped}
        pricing={pricing}
        previous={prevScoped && prevScoped.length ? prevScoped : undefined}
        {...c}
        metrics={["cost", "tokens", "requests", "avgCostPerRequest"]}
        compareLabel={range ? "vs window before" : undefined}
      />
      {budget && !active && (
        <div style={card}>
          <BudgetGauge data={data} pricing={pricing} budget={budget.amount} periodStart={budget.periodStart} periodEnd={budget.periodEnd} now={budget.now} {...c} />
        </div>
      )}
      <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(min(360px, 100%), 1fr))", alignItems: "start" }}>
        <div style={card}>
          <CostOverTimeChart
            title="Spend"
            data={byModel}
            pricing={pricing}
            granularity={granularity}
            stackBy="model"
            spikes={spikes}
            annotations={annotations}
            onRangeSelect={onRange}
            selectedRange={range}
            {...c}
          />
        </div>
        <div style={card}>
          <TokenUsageChart title="Tokens" data={byModel} granularity={granularity} annotations={annotations} onRangeSelect={onRange} selectedRange={range} />
        </div>
        <div style={card}>
          <CostByModelChart
            title="Cost by model"
            subtitle={interactive ? "Click a model to filter" : undefined}
            data={inRange}
            pricing={pricing}
            onSelect={onModel}
            selected={model}
            {...c}
          />
        </div>
        <div style={card}>
          <TokenBreakdownChart title="Where tokens and money go" data={scoped} pricing={pricing} {...c} />
        </div>
        {hasCache && (
          <div style={card}>
            <CacheEfficiencyChart title="Prompt caching" data={scoped} pricing={pricing} granularity={granularity} {...c} />
          </div>
        )}
        {hasLatency && (
          <div style={card}>
            <LatencyChart title="Latency" data={scoped} granularity={granularity} />
          </div>
        )}
        {hasWaste && (
          <div style={card}>
            <WasteChart title="Wasted spend" data={scoped} pricing={pricing} granularity={granularity} {...c} />
          </div>
        )}
      </div>
    </div>
  );
}

function FilterBar(p: {
  range?: { start: Date; end: Date };
  model?: string;
  granularity: Granularity;
  active: boolean;
  onClearRange: () => void;
  onClearModel: () => void;
  onClear: () => void;
}) {
  const g = p.granularity === "month" ? "month" : p.granularity === "hour" || p.granularity === "minute" ? "hour" : "day";
  const fmtDay = (d: Date) => (g === "hour" ? `${formatDate(d, "day")} ${formatDate(d, "hour")}` : formatDate(d, g));
  const label = p.range ? `${fmtDay(p.range.start)} – ${fmtDay(new Date(toDate(p.range.end).getTime() - 1))}` : "";
  return (
    <div
      className="tc-filterbar"
      role="toolbar"
      aria-label="Dashboard filters"
      style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, fontSize: 13, color: ink.secondary, minHeight: 28 }}
    >
      {!p.active && <span>Drag across a time chart to zoom in · click a model to filter · click a legend item to hide it</span>}
      {p.range && <Chip label={label} onClear={p.onClearRange} />}
      {p.model && <Chip label={`Model: ${p.model}`} onClear={p.onClearModel} />}
      {p.range && p.model && (
        <button type="button" onClick={p.onClear} style={{ all: "unset", cursor: "pointer", textDecoration: "underline", color: ink.secondary }}>
          Clear all
        </button>
      )}
    </div>
  );
}

function Chip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "3px 4px 3px 10px",
        borderRadius: 999,
        background: "var(--tc-track, #eef4fc)",
        color: ink.primary,
        fontWeight: 500,
      }}
    >
      {label}
      <button
        type="button"
        aria-label={`Remove filter ${label}`}
        onClick={onClear}
        style={{ all: "unset", cursor: "pointer", width: 18, height: 18, borderRadius: 999, display: "inline-grid", placeItems: "center", color: ink.secondary }}
      >
        ×
      </button>
    </span>
  );
}
