import * as React from "react";
import {
  BudgetGauge,
  CacheEfficiencyChart,
  ContextWindowMeter,
  CostByModelChart,
  CostHistogram,
  CostOverTimeChart,
  LatencyChart,
  ModelComparisonChart,
  RateLimitMeter,
  Sparkline,
  TokenBreakdownChart,
  TokenUsageChart,
  UnitCostChart,
  UsageDashboard,
  UsageHeatmap,
  UsageSummary,
  bucketByTime,
  filterRange,
} from "../src";
import { makeRecords, pricing } from "./sample-data";

// Shared demo data (also what the README snippets refer to)
export const records = makeRecords({ days: 30, perDay: 400, end: Date.UTC(2026, 11, 1) });
export const lastMonth = makeRecords({ days: 31, end: Date.UTC(2026, 10, 1), seed: 3, perDay: 350 });
export const history = makeRecords({ days: 182, end: Date.UTC(2026, 11, 1), seed: 11, perDay: 120 });
export { pricing };

export interface Example {
  id: string;
  title: string;
  blurb: string;
  code: string;
  element: React.ReactElement;
  /** Render width in px for the screenshot. */
  width?: number;
  /** Hover this selector (nth bar etc.) for a tooltip screenshot. */
  hover?: { selector: string; index: number };
}

export const examples: Example[] = [
  {
    id: "usage-summary",
    title: "UsageSummary",
    blurb: "KPI tiles with deltas against a previous period and a sparkline each. Cost going up is shown as bad, cache hit rate going up as good.",
    code: `<UsageSummary
  data={records}
  previous={lastMonth}
  pricing={pricing}
  metrics={["cost", "tokens", "avgCostPerRequest", "cacheHitRate"]}
  compareLabel="vs last month"
/>`,
    element: (
      <UsageSummary data={records} previous={lastMonth} pricing={pricing} metrics={["cost", "tokens", "avgCostPerRequest", "cacheHitRate"]} compareLabel="vs last month" />
    ),
    width: 860,
  },
  {
    id: "token-usage",
    title: "TokenUsageChart",
    blurb: "Tokens per day, stacked by type: fresh input, cache reads, cache writes, output and reasoning.",
    code: `<TokenUsageChart
  title="Tokens per day"
  data={records}
  granularity="day"
/>`,
    element: <TokenUsageChart title="Tokens per day" data={records} granularity="day" />,
    hover: { selector: ".tc-hover rect", index: 24 },
  },
  {
    id: "cost-over-time",
    title: "CostOverTimeChart — stacked by model",
    blurb: "Spend per day, split by model (or any tag). More than 8 groups fold into “Other”.",
    code: `<CostOverTimeChart
  title="Daily spend by model"
  data={records}
  pricing={pricing}
  stackBy="model"
/>`,
    element: <CostOverTimeChart title="Daily spend by model" data={records} pricing={pricing} stackBy="model" />,
    hover: { selector: ".tc-hover rect", index: 26 },
  },
  {
    id: "cost-cumulative",
    title: "CostOverTimeChart — cumulative with budget and forecast",
    blurb: "Running spend against a monthly budget, with a straight-line forecast to the end of the period.",
    code: `<CostOverTimeChart
  title="November spend"
  data={filterRange(records, { end: Date.UTC(2026, 10, 21) })}
  pricing={pricing}
  cumulative
  budget={300}
  periodEnd={Date.UTC(2026, 11, 1)}
/>`,
    element: (
      <CostOverTimeChart
        title="November spend"
        data={filterRange(records, { end: Date.UTC(2026, 10, 21) })}
        pricing={pricing}
        cumulative
        budget={300}
        periodEnd={Date.UTC(2026, 11, 1)}
      />
    ),
  },
  {
    id: "cost-by-model",
    title: "CostByModelChart",
    blurb: "Ranked bars — where the money goes. Group by model, or by any tag (team, user, feature, API key); rank by cost, tokens, requests, cost per request or latency.",
    code: `<CostByModelChart
  title="Cost by model"
  data={records}
  pricing={pricing}
/>

<CostByModelChart
  title="Cost by team"
  data={records}
  pricing={pricing}
  by="tag:team"
/>`,
    element: (
      <div style={{ display: "grid", gap: 24 }}>
        <CostByModelChart title="Cost by model" data={records} pricing={pricing} />
        <CostByModelChart title="Cost by team" data={records} pricing={pricing} by="tag:team" />
      </div>
    ),
  },
  {
    id: "token-breakdown",
    title: "TokenBreakdownChart",
    blurb: "Share of tokens vs share of cost by token type. Output is a small slice of the tokens but a big slice of the bill.",
    code: `<TokenBreakdownChart
  title="Where tokens — and money — go"
  data={records}
  pricing={pricing}
/>`,
    element: <TokenBreakdownChart title="Where tokens — and money — go" data={records} pricing={pricing} />,
  },
  {
    id: "budget-gauge",
    title: "BudgetGauge",
    blurb: "Spend against a budget. The fill colour shows severity, ticks mark your alert thresholds, and the dashed marker is the end-of-period forecast.",
    code: `<BudgetGauge
  data={filterRange(records, { end: Date.UTC(2026, 10, 21) })}
  pricing={pricing}
  budget={300}
  periodStart={Date.UTC(2026, 10, 1)}
  periodEnd={Date.UTC(2026, 11, 1)}
  now={Date.UTC(2026, 10, 21)}
/>`,
    element: (
      <BudgetGauge
        data={filterRange(records, { end: Date.UTC(2026, 10, 21) })}
        pricing={pricing}
        budget={300}
        periodStart={Date.UTC(2026, 10, 1)}
        periodEnd={Date.UTC(2026, 11, 1)}
        now={Date.UTC(2026, 10, 21)}
      />
    ),
  },
  {
    id: "context-window",
    title: "ContextWindowMeter",
    blurb: "How full a conversation's context window is, and with what. Put it in your chat UI.",
    code: `<ContextWindowMeter
  model="claude-sonnet-4"
  limit={200_000}
  reserveOutput={16_000}
  segments={[
    { label: "System prompt", tokens: 4_200 },
    { label: "Tools", tokens: 11_800 },
    { label: "Files", tokens: 61_000 },
    { label: "Conversation", tokens: 58_500 },
  ]}
/>`,
    element: (
      <ContextWindowMeter
        model="claude-sonnet-4"
        limit={200_000}
        reserveOutput={16_000}
        segments={[
          { label: "System prompt", tokens: 4_200 },
          { label: "Tools", tokens: 11_800 },
          { label: "Files", tokens: 61_000 },
          { label: "Conversation", tokens: 58_500 },
        ]}
      />
    ),
  },
  {
    id: "rate-limits",
    title: "RateLimitMeter",
    blurb: "Headroom on each rate limit. Feed it the rate-limit response headers.",
    code: `<RateLimitMeter
  title="Rate limits"
  limits={[
    { label: "Tokens per minute", used: 412_000, limit: 450_000, resetsInMs: 23_000 },
    { label: "Requests per minute", used: 610, limit: 1_000,
      format: (v) => v.toLocaleString() },
    { label: "Tokens per day", used: 18_400_000, limit: 50_000_000 },
  ]}
/>`,
    element: (
      <RateLimitMeter
        title="Rate limits"
        limits={[
          { label: "Tokens per minute", used: 412_000, limit: 450_000, resetsInMs: 23_000 },
          { label: "Requests per minute", used: 610, limit: 1_000, format: (v) => v.toLocaleString("en-US") },
          { label: "Tokens per day", used: 18_400_000, limit: 50_000_000 },
        ]}
      />
    ),
  },
  {
    id: "cache-efficiency",
    title: "CacheEfficiencyChart",
    blurb: "Prompt-cache effectiveness: input tokens split into cache reads, cache writes and uncached input, with the hit rate and money saved.",
    code: `<CacheEfficiencyChart
  title="Prompt caching"
  data={records}
  pricing={pricing}
/>`,
    element: <CacheEfficiencyChart title="Prompt caching" data={records} pricing={pricing} />,
  },
  {
    id: "cost-histogram",
    title: "CostHistogram",
    blurb: "Distribution of cost per request (log scale), with p50 and p95 markers. Also works for tokens, input/output tokens, latency and TTFT.",
    code: `<CostHistogram
  title="Cost per request"
  data={records}
  pricing={pricing}
/>`,
    element: <CostHistogram title="Cost per request" data={records} pricing={pricing} />,
  },
  {
    id: "latency",
    title: "LatencyChart",
    blurb: "p50 / p95 / p99 latency (or time to first token) per bucket, with an optional target line.",
    code: `<LatencyChart
  title="Latency"
  data={records}
  granularity="day"
  target={{ value: 15_000, label: "SLO 15 s" }}
/>`,
    element: <LatencyChart title="Latency" data={records} granularity="day" target={{ value: 15_000, label: "SLO 15 s" }} />,
  },
  {
    id: "unit-cost",
    title: "UnitCostChart",
    blurb: "Unit economics: blended cost per 1M tokens (or per request), overall or per model.",
    code: `<UnitCostChart
  title="Cost per 1M tokens"
  data={records}
  pricing={pricing}
  by="model"
/>`,
    element: <UnitCostChart title="Cost per 1M tokens" data={records} pricing={pricing} by="model" />,
  },
  {
    id: "model-comparison",
    title: "ModelComparisonChart",
    blurb: "Cost vs speed per model. Bottom-left is cheap and fast.",
    code: `<ModelComparisonChart
  title="Cost vs latency"
  data={records}
  pricing={pricing}
/>`,
    element: <ModelComparisonChart title="Cost vs latency" data={records} pricing={pricing} />,
  },
  {
    id: "heatmap",
    title: "UsageHeatmap",
    blurb: "A GitHub-style calendar of daily tokens, cost or requests.",
    code: `<UsageHeatmap
  title="Daily tokens, last 6 months"
  data={history}
  pricing={pricing}
/>`,
    element: <UsageHeatmap title="Daily tokens, last 6 months" data={history} pricing={pricing} />,
  },
  {
    id: "sparkline",
    title: "Sparkline",
    blurb: "A tiny trend line for tables and custom tiles.",
    code: `const daily = bucketByTime(records, { pricing }).map((b) => b.cost);

<Sparkline values={daily} width={160} height={36} area />`,
    element: <SparkDemo />,
    width: 420,
  },
  {
    id: "dashboard",
    title: "UsageDashboard",
    blurb: "The main charts together on one page. Use it as-is or as a starting point.",
    code: `<UsageDashboard
  data={records}
  previous={lastMonth}
  pricing={pricing}
  budget={{ amount: 400, periodStart: Date.UTC(2026, 10, 1), periodEnd: Date.UTC(2026, 11, 1) }}
/>`,
    element: (
      <UsageDashboard
        data={records}
        previous={lastMonth}
        pricing={pricing}
        budget={{ amount: 400, periodStart: Date.UTC(2026, 10, 1), periodEnd: Date.UTC(2026, 11, 1)}}
      />
    ),
    width: 1200,
  },
];

function SparkDemo() {
  const daily = bucketByTime(records, { pricing }).map((b) => b.cost);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16, fontFamily: "system-ui, sans-serif", fontSize: 13 }}>
      <span style={{ color: "#666" }}>Daily spend, 30 days</span>
      <Sparkline values={daily} width={160} height={36} area />
    </div>
  );
}
