# Changelog

## 0.2.0 — 2026-12-30

New charts
- `TraceWaterfall`: one agent run on a timeline (LLM calls, tool calls, sub-agents) with the cost of each step and the most expensive one highlighted.
- `CostSimulatorChart` + `simulateCost`: re-price real traffic under "what if" scenarios: switch models (all or a share), raise the cache hit rate, shorten outputs, new prices, filters.
- `CostTreemap` (one or two levels, e.g. team → model) and `CostFlowChart` (Sankey, e.g. team → model → token type).
- `WasteChart` + `wasteSummary`: spend on billed errors, cancelled calls and replies cut off at max tokens; retries reported separately.
- `LiveUsageChart` + `useLiveUsage`: a rolling real-time window with tokens/sec, spend per minute and TTFT.

New on existing charts
- `UsageDashboard` is linked: drag across Spend or Tokens to zoom every panel, click a model to filter, controlled `filter` / `onFilterChange`, filter chips, comparison against the window before, `annotations`, spike flags and a wasted-spend panel.
- `CostOverTimeChart` / `TokenUsageChart`: `spikes`, `annotations`, `previous` (dashed comparison line, also on the cumulative view), `onRangeSelect`, `selectedRange`.
- Clickable legends hide and show series on every stacked and line chart.
- `CostByModelChart`: `previous` (change per bar), `onSelect`, `selected`.
- `LatencyChart`: `metric="throughput"` (output tokens per second) and `annotations`.

Data
- `fromOtelSpans` / `fromOtelTrace`: OpenTelemetry GenAI semantic conventions and OpenInference spans → records or trace spans.
- `detectSpikes` / `findSpikes`, `comparePeriods` / `previousRange` / `shiftRecords`, `layoutTrace` / `traceToRecords`, `throughput`.
- `UsageRecord` gains optional `status` and `attempt`.

## 0.1.0 — 2026-12-02

First release.

- Charts: `UsageSummary`, `TokenUsageChart`, `CostOverTimeChart` (stacked or cumulative with budget and forecast), `CostByModelChart`, `TokenBreakdownChart`, `BudgetGauge`, `ContextWindowMeter`, `RateLimitMeter`, `CacheEfficiencyChart`, `CostHistogram`, `LatencyChart`, `UnitCostChart`, `ModelComparisonChart`, `UsageHeatmap`, `Sparkline`, `UsageDashboard`.
- `normalizeUsage` for OpenAI (Chat Completions and Responses), Anthropic, Gemini, Bedrock and the Vercel AI SDK.
- Cost, cache-savings, bucketing, grouping, percentile and forecast helpers in `tokencharts/core`.
- Light and dark themes via CSS variables, keyboard tooltips and screen-reader data tables.
