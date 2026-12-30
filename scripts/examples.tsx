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
  TraceWaterfall,
  CostSimulatorChart,
  CostTreemap,
  CostFlowChart,
  WasteChart,
  LiveUsageChart,
  type UsageRecord,
} from "../src";
import { makeRecords, makeTrace, pricing } from "./sample-data";

// Shared demo data (also what the README snippets refer to)
export const records = makeRecords({ days: 30, perDay: 400, end: Date.UTC(2026, 11, 1), incident: true, outcomes: true });
export const lastMonth = makeRecords({ days: 31, end: Date.UTC(2026, 10, 1), seed: 3, perDay: 350 });
export const history = makeRecords({ days: 182, end: Date.UTC(2026, 11, 1), seed: 11, perDay: 120 });
export const trace = makeTrace();
export { pricing };

/** Five minutes of streaming traffic ending at LIVE_NOW, for the live chart. */
export const LIVE_NOW = Date.UTC(2026, 11, 1, 14, 30, 0);
export const liveRecords: UsageRecord[] = (() => {
  const out: UsageRecord[] = [];
  let s = 42;
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let t = LIVE_NOW - 5 * 60_000; t < LIVE_NOW; t += 400 + r() * 1400) {
    const burst = t > LIVE_NOW - 95_000 && t < LIVE_NOW - 55_000 ? 2.4 : 1;
    const input = Math.round((1500 + r() * 4000) * burst);
    out.push({
      timestamp: t,
      model: r() < 0.6 ? "gpt-4.1-mini" : "claude-sonnet-4",
      usage: { input, cachedInput: Math.round(input * r()), cacheWrite: 0, output: Math.round(200 + r() * 600), reasoning: 0 },
      ttftMs: Math.round(250 + r() * 700),
      latencyMs: Math.round(1200 + r() * 3000),
    });
  }
  return out;
})();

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
    id: "trace-waterfall",
    title: "TraceWaterfall",
    blurb: "One agent run on a timeline: every LLM call, tool call and sub-agent, what each one cost, and the most expensive step in red. The light part of an LLM bar is the wait for the first token. Feed it your own spans or OpenTelemetry traces with fromOtelTrace.",
    code: `<TraceWaterfall
  title="Support agent run"
  spans={trace}            // or fromOtelTrace(otlpJson)
  pricing={pricing}
/>`,
    element: <TraceWaterfall title="Support agent run" spans={trace} pricing={pricing} />,
    width: 900,
    hover: { selector: ".tc-plot > g:not(.tc-x-axis)", index: 9 },
  },
  {
    id: "cost-simulator",
    title: "CostSimulatorChart",
    blurb: "What would last month have cost if…? Replays your real traffic with other models, a higher cache hit rate, shorter answers or new prices.",
    code: `<CostSimulatorChart
  title="What if…"
  data={records}
  pricing={pricing}
  scenarios={[
    { label: "Move 60% of gpt-4.1 to gpt-4.1-mini",
      switchModel: { "gpt-4.1": "gpt-4.1-mini" }, share: 0.6 },
    { label: "Cache hit rate 80%", cacheHitRate: 0.8 },
    { label: "Answers 25% shorter", outputScale: 0.75 },
    { label: "Sonnet → Haiku for support-bot",
      switchModel: { "claude-sonnet-4": "claude-haiku-3.5" },
      filter: (r) => r.tags?.team === "support-bot" },
    { label: "Everything on o4-mini", switchModel: () => "o4-mini" },
  ]}
/>`,
    element: (
      <CostSimulatorChart
        title="What if…"
        data={records}
        pricing={pricing}
        scenarios={[
          { label: "Move 60% of gpt-4.1 to gpt-4.1-mini", switchModel: { "gpt-4.1": "gpt-4.1-mini" }, share: 0.6 },
          { label: "Cache hit rate 80%", cacheHitRate: 0.8 },
          { label: "Answers 25% shorter", outputScale: 0.75 },
          { label: "Sonnet → Haiku for support-bot", switchModel: { "claude-sonnet-4": "claude-haiku-3.5" }, filter: (r) => r.tags?.team === "support-bot" },
          { label: "Everything on o4-mini", switchModel: () => "o4-mini" },
        ]}
      />
    ),
    hover: { selector: ".tc-plot > g", index: 1 },
  },
  {
    id: "cost-spikes",
    title: "CostOverTimeChart — spikes, notes and last period",
    blurb: "Unusual jumps are flagged automatically and blamed on the model behind them. Add your own notes (deploys, prompt changes) and a dashed line for the previous period.",
    code: `<CostOverTimeChart
  title="Daily spend"
  data={records}
  pricing={pricing}
  spikes                          // or { threshold: 3, by: "tag:team" }
  previous={lastMonth}
  previousLabel="October"
  annotations={[
    { at: Date.UTC(2026, 10, 12), label: "Prompt caching on" },
  ]}
/>`,
    element: (
      <CostOverTimeChart
        title="Daily spend"
        data={records}
        pricing={pricing}
        spikes
        previous={lastMonth}
        previousLabel="October"
        annotations={[{ at: Date.UTC(2026, 10, 12), label: "Prompt caching on" }]}
      />
    ),
    hover: { selector: ".tc-hover rect", index: 21 },
  },
  {
    id: "cost-treemap",
    title: "CostTreemap",
    blurb: "Spend as nested boxes: each team, and the models it pays for. Group by any tag (feature, user, API key) or by model.",
    code: `<CostTreemap
  title="Spend by team and model"
  data={records}
  pricing={pricing}
  by={["tag:team", "model"]}
/>`,
    element: <CostTreemap title="Spend by team and model" data={records} pricing={pricing} by={["tag:team", "model"]} />,
  },
  {
    id: "cost-flow",
    title: "CostFlowChart",
    blurb: "Follow the money: from the team that spent it, through the model, to the kind of tokens it bought.",
    code: `<CostFlowChart
  title="Where the money flows"
  data={records}
  pricing={pricing}
  levels={["tag:team", "model", "tokenKind"]}
/>`,
    element: <CostFlowChart title="Where the money flows" data={records} pricing={pricing} levels={["tag:team", "model", "tokenKind"]} />,
    width: 900,
  },
  {
    id: "period-compare",
    title: "CostByModelChart — vs last period",
    blurb: "Pass the previous period to see what grew and what shrank. Cost going up shows in red.",
    code: `<CostByModelChart
  title="Cost by team, vs October"
  data={records}
  previous={lastMonth}
  pricing={pricing}
  by="tag:team"
/>`,
    element: <CostByModelChart title="Cost by team, vs October" data={records} previous={lastMonth} pricing={pricing} by="tag:team" />,
  },
  {
    id: "waste",
    title: "WasteChart",
    blurb: "Spend that bought nothing: billed errors, cancelled streams and answers cut off at max tokens. Set status (and attempt for retries) on your records.",
    code: `// on each record: status: "ok" | "error" | "cancelled" | "truncated", attempt?: number
<WasteChart
  title="Wasted spend"
  data={records}
  pricing={pricing}
/>`,
    element: <WasteChart title="Wasted spend" data={records} pricing={pricing} />,
  },
  {
    id: "throughput",
    title: "LatencyChart — throughput",
    blurb: "Generation speed in output tokens per second, after the first token. p10 shows your slowest calls.",
    code: `<LatencyChart
  title="Output tokens per second"
  data={records}
  granularity="day"
  metric="throughput"
/>`,
    element: <LatencyChart title="Output tokens per second" data={records} granularity="day" metric="throughput" />,
  },
  {
    id: "live",
    title: "LiveUsageChart",
    blurb: "The last five minutes in 10-second bars that scroll as calls stream in, with tokens/sec, spend per minute and time to first token. Pair it with useLiveUsage.",
    code: `const live = useLiveUsage();                 // rolling 5-minute window
useEffect(() => socket.on("llm-call", live.push), []);

<LiveUsageChart
  title="Right now"
  data={live.records}
  pricing={pricing}
/>`,
    element: <LiveUsageChart title="Right now" data={liveRecords} pricing={pricing} now={LIVE_NOW} />,
  },
  {
    id: "dashboard",
    title: "UsageDashboard",
    blurb: "The main charts together on one page, linked: drag across Spend or Tokens to zoom every panel to those days, click a model to filter by it, click a legend item to hide it. Use it as-is or as a starting point.",
    code: `<UsageDashboard
  data={records}
  previous={lastMonth}
  pricing={pricing}
  budget={{ amount: 400, periodStart: Date.UTC(2026, 10, 1), periodEnd: Date.UTC(2026, 11, 1) }}
  annotations={[{ at: Date.UTC(2026, 10, 12), label: "Prompt caching on" }]}
/>`,
    element: (
      <UsageDashboard
        data={records}
        previous={lastMonth}
        pricing={pricing}
        budget={{ amount: 400, periodStart: Date.UTC(2026, 10, 1), periodEnd: Date.UTC(2026, 11, 1)}}
        annotations={[{ at: Date.UTC(2026, 10, 12), label: "Prompt caching on" }]}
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
