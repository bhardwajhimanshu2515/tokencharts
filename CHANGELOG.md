# Changelog

## 0.1.0 — 2026-12-02

First release.

- Charts: `UsageSummary`, `TokenUsageChart`, `CostOverTimeChart` (stacked or cumulative with budget and forecast), `CostByModelChart`, `TokenBreakdownChart`, `BudgetGauge`, `ContextWindowMeter`, `RateLimitMeter`, `CacheEfficiencyChart`, `CostHistogram`, `LatencyChart`, `UnitCostChart`, `ModelComparisonChart`, `UsageHeatmap`, `Sparkline`, `UsageDashboard`.
- `normalizeUsage` for OpenAI (Chat Completions and Responses), Anthropic, Gemini, Bedrock and the Vercel AI SDK.
- Cost, cache-savings, bucketing, grouping, percentile and forecast helpers in `tokencharts/core`.
- Light and dark themes via CSS variables, keyboard tooltips and screen-reader data tables.
