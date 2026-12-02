# tokencharts

**React charts for LLM token usage and cost.**

Token stacks, spend over time, cost by model, budgets, context windows, rate limits, prompt-cache savings, latency percentiles and more. Pass in the `usage` object you already get back from OpenAI, Anthropic, Gemini, Bedrock or the Vercel AI SDK.

- **Made for LLM data.** Splits fresh input, cache reads, cache writes, output and reasoning tokens correctly for every provider. You no longer have to remember which totals include what.
- **Cost math included.** Per-model pricing with prefix matching, cache savings, unit cost, spend forecasts and budget burn.
- **No chart library.** Plain SVG + React. Works with SSR, Next.js App Router, light and dark mode, keyboard and screen readers.
- **Framework-free core.** All the data helpers live in `tokencharts/core` with zero dependencies, for use on the server or in other UI libraries.

**[Live demo →](https://bhardwajhimanshu2515.github.io/tokencharts/)**

![UsageDashboard](docs/images/dashboard.png)

## Contents

[Install](#install) · [Quick start](#quick-start) · [Your data](#your-data) · [Charts](#charts) · [Data helpers](#data-helpers) · [Theming](#theming-and-dark-mode) · [Accessibility](#accessibility) · [License](#license)

Charts: [UsageSummary](#usagesummary) · [TokenUsageChart](#tokenusagechart) · [CostOverTimeChart](#costovertimechart--stacked-by-model) · [CostOverTimeChart](#costovertimechart--cumulative-with-budget-and-forecast) · [CostByModelChart](#costbymodelchart) · [TokenBreakdownChart](#tokenbreakdownchart) · [BudgetGauge](#budgetgauge) · [ContextWindowMeter](#contextwindowmeter) · [RateLimitMeter](#ratelimitmeter) · [CacheEfficiencyChart](#cacheefficiencychart) · [CostHistogram](#costhistogram) · [LatencyChart](#latencychart) · [UnitCostChart](#unitcostchart) · [ModelComparisonChart](#modelcomparisonchart) · [UsageHeatmap](#usageheatmap) · [Sparkline](#sparkline) · [UsageDashboard](#usagedashboard)

## Install

```bash
npm install tokencharts
```

React 17 or newer is the only peer dependency.

## Quick start

```tsx
import { UsageDashboard, normalizeUsage, type UsageRecord, type PricingTable } from "tokencharts";
import "tokencharts/styles.css"; // optional: dark mode + theme variables

// Your prices per 1M tokens. tokencharts ships no price list on purpose,
// because provider prices change. Keys match by exact id, then longest prefix, then "*".
const pricing: PricingTable = {
  "gpt-4.1": { input: 2, cachedInput: 0.5, output: 8 },
  "claude-sonnet-4": { input: 3, cachedInput: 0.3, cacheWrite: 3.75, output: 15 },
};

// One record per LLM call, e.g. read from your logs or database
const records: UsageRecord[] = calls.map((c) => ({
  timestamp: c.createdAt,
  model: c.model,
  usage: normalizeUsage(c.usage), // raw usage object from any provider
  latencyMs: c.latencyMs,
  tags: { team: c.team, user: c.userId },
}));

export default function UsagePage() {
  return <UsageDashboard data={records} pricing={pricing} />;
}
```

> The prices in this README and the demo are placeholders. Use your provider's current price list.

## Your data

Every chart takes `data: UsageRecord[]`:

```ts
interface UsageRecord {
  timestamp: Date | string | number;
  model: string;
  usage: TokenUsage;            // see below
  cost?: number;                // if you already know it; otherwise computed from `pricing`
  latencyMs?: number;
  ttftMs?: number;              // time to first token
  requests?: number;            // if one record is a pre-aggregated bucket (default 1)
  tags?: Record<string, string>; // anything to group by: team, user, feature, api key…
}

interface TokenUsage {          // non-overlapping parts: they add up to the total
  input: number;                // fresh (uncached) input
  cachedInput: number;          // cache reads
  cacheWrite: number;           // cache writes
  output: number;               // visible output, excluding reasoning
  reasoning: number;            // reasoning / thinking tokens
}
```

### From any provider: `normalizeUsage`

Each provider counts tokens differently. For example, OpenAI's `prompt_tokens` already include cached tokens, but Anthropic's `input_tokens` don't. `normalizeUsage` detects the shape and returns clean, non-overlapping parts:

```ts
import { normalizeUsage } from "tokencharts";

normalizeUsage(openaiChatCompletion.usage);   // prompt_tokens, *_details.cached_tokens / reasoning_tokens
normalizeUsage(openaiResponse.usage);         // input_tokens, input_tokens_details, output_tokens_details
normalizeUsage(anthropicMessage.usage);       // input_tokens, cache_read_input_tokens, cache_creation_input_tokens
normalizeUsage(geminiResponse.usageMetadata); // promptTokenCount, cachedContentTokenCount, thoughtsTokenCount
normalizeUsage(bedrockConverse.usage);        // inputTokens, cacheReadInputTokens, cacheWriteInputTokens
normalizeUsage(aiSdkResult.usage);            // AI SDK v5 flat fields and v6+ inputTokenDetails / outputTokenDetails
```

All time bucketing is in **UTC**, matching provider dashboards.

## Charts

All charts accept `width` (omit to fill the parent), `height`, `title`, `subtitle`, `className`, `style`, `ariaLabel` and `hideLegend`. Cost charts accept `currency` and `locale`.

The snippets below use generated demo data: `records` (this month), `lastMonth`, `history` (6 months) and `pricing`.

### UsageSummary

KPI tiles with deltas against a previous period and a sparkline each. Cost going up is shown as bad, cache hit rate going up as good.

![UsageSummary](docs/images/usage-summary.png)

```tsx
<UsageSummary
  data={records}
  previous={lastMonth}
  pricing={pricing}
  metrics={["cost", "tokens", "avgCostPerRequest", "cacheHitRate"]}
  compareLabel="vs last month"
/>
```

| Prop | Description |
| --- | --- |
| `data, pricing` | Records and prices |
| `previous` | Records for the comparison period; enables deltas |
| `metrics` | `cost` `tokens` `requests` `avgCostPerRequest` `costPerMillion` `cacheHitRate` `p50Latency` `p95Latency` |
| `sparkline` | Bucket size for the trend lines, or `false` |
| `compareLabel` | Text after the delta, e.g. "vs last month" |

### TokenUsageChart

Tokens per day, stacked by type: fresh input, cache reads, cache writes, output and reasoning.

![TokenUsageChart](docs/images/token-usage.png)

<details><summary>Hover / keyboard tooltip</summary>

![TokenUsageChart with tooltip](docs/images/token-usage-hover.png)

</details>

```tsx
<TokenUsageChart
  title="Tokens per day"
  data={records}
  granularity="day"
/>
```

| Prop | Description |
| --- | --- |
| `granularity` | `"minute" | "hour" | "day" | "week" | "month"` (UTC) |
| `kinds` | Which token types to stack (default: all with data) |
| `labels` | Rename token types, e.g. `{ output: "Completion" }` |
| `start, end` | Force the range; empty buckets are filled |

### CostOverTimeChart — stacked by model

Spend per day, split by model (or any tag). More than 8 groups fold into “Other”.

![CostOverTimeChart — stacked by model](docs/images/cost-over-time.png)

<details><summary>Hover / keyboard tooltip</summary>

![CostOverTimeChart — stacked by model with tooltip](docs/images/cost-over-time-hover.png)

</details>

```tsx
<CostOverTimeChart
  title="Daily spend by model"
  data={records}
  pricing={pricing}
  stackBy="model"
/>
```

| Prop | Description |
| --- | --- |
| `stackBy` | `"model"`, `"tag:team"`, `"tag:user"`… or `(record) => string` |
| `limit` | Max groups before folding into “Other” (≤ 8) |
| `colors` | Pin colours to keys across charts |
| `budget` | Dashed reference line |

### CostOverTimeChart — cumulative with budget and forecast

Running spend against a monthly budget, with a straight-line forecast to the end of the period.

![CostOverTimeChart — cumulative with budget and forecast](docs/images/cost-cumulative.png)

```tsx
<CostOverTimeChart
  title="November spend"
  data={filterRange(records, { end: Date.UTC(2026, 10, 21) })}
  pricing={pricing}
  cumulative
  budget={300}
  periodEnd={Date.UTC(2026, 11, 1)}
/>
```

| Prop | Description |
| --- | --- |
| `cumulative` | Running total instead of per-bucket spend |
| `budget` | Budget for the period |
| `periodEnd` | Draws the forecast to this date; turns ⚠ when it crosses the budget |

### CostByModelChart

Ranked bars — where the money goes. Group by model, or by any tag (team, user, feature, API key); rank by cost, tokens, requests, cost per request or latency.

![CostByModelChart](docs/images/cost-by-model.png)

```tsx
<CostByModelChart
  title="Cost by model"
  data={records}
  pricing={pricing}
/>

<CostByModelChart
  title="Cost by team"
  data={records}
  pricing={pricing}
  by="tag:team"
/>
```

| Prop | Description |
| --- | --- |
| `by` | `"model"` (default), `"tag:<name>"`, or a function |
| `metric` | `cost` `tokens` `requests` `costPerRequest` `latencyP50` `latencyP95` |
| `limit` | Max bars (default 8) |

### TokenBreakdownChart

Share of tokens vs share of cost by token type. Output is a small slice of the tokens but a big slice of the bill.

![TokenBreakdownChart](docs/images/token-breakdown.png)

```tsx
<TokenBreakdownChart
  title="Where tokens — and money — go"
  data={records}
  pricing={pricing}
/>
```

| Prop | Description |
| --- | --- |
| `data + pricing` | Aggregate breakdown |
| `usage + model + pricing` | Or one call's raw `usage` object, any provider |
| `rows` | `["tokens", "cost"]` by default when prices are known |

### BudgetGauge

Spend against a budget. The fill colour shows severity, ticks mark your alert thresholds, and the dashed marker is the end-of-period forecast.

![BudgetGauge](docs/images/budget-gauge.png)

```tsx
<BudgetGauge
  data={filterRange(records, { end: Date.UTC(2026, 10, 21) })}
  pricing={pricing}
  budget={300}
  periodStart={Date.UTC(2026, 10, 1)}
  periodEnd={Date.UTC(2026, 11, 1)}
  now={Date.UTC(2026, 10, 21)}
/>
```

| Prop | Description |
| --- | --- |
| `budget` | Amount for the period |
| `spent` | Spend so far (or pass `data` + `pricing`) |
| `periodStart, periodEnd, now` | Enables the forecast marker |
| `thresholds` | Alert ticks as fractions (default `[0.5, 0.75, 0.9]`) |

### ContextWindowMeter

How full a conversation's context window is, and with what. Put it in your chat UI.

![ContextWindowMeter](docs/images/context-window.png)

```tsx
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
```

| Prop | Description |
| --- | --- |
| `limit` | Context window size in tokens |
| `segments` | `{ label, tokens, color? }[]` — what fills the window |
| `usage` | Or the last call's raw `usage`; input tokens count as context |
| `reserveOutput` | Tokens kept free for the reply |
| `warnAt` | Fraction where it turns to a warning (default 0.75) |

### RateLimitMeter

Headroom on each rate limit. Feed it the rate-limit response headers.

![RateLimitMeter](docs/images/rate-limits.png)

```tsx
<RateLimitMeter
  title="Rate limits"
  limits={[
    { label: "Tokens per minute", used: 412_000, limit: 450_000, resetsInMs: 23_000 },
    { label: "Requests per minute", used: 610, limit: 1_000,
      format: (v) => v.toLocaleString() },
    { label: "Tokens per day", used: 18_400_000, limit: 50_000_000 },
  ]}
/>
```

| Prop | Description |
| --- | --- |
| `limits` | `{ label, used, limit, resetsInMs?, format? }[]` |
| `warnAt` | Fraction where a meter turns to a warning (default 0.75) |

### CacheEfficiencyChart

Prompt-cache effectiveness: input tokens split into cache reads, cache writes and uncached input, with the hit rate and money saved.

![CacheEfficiencyChart](docs/images/cache-efficiency.png)

```tsx
<CacheEfficiencyChart
  title="Prompt caching"
  data={records}
  pricing={pricing}
/>
```

| Prop | Description |
| --- | --- |
| `data, pricing` | Savings are computed from your cache read/write prices |

### CostHistogram

Distribution of cost per request (log scale), with p50 and p95 markers. Also works for tokens, input/output tokens, latency and TTFT.

![CostHistogram](docs/images/cost-histogram.png)

```tsx
<CostHistogram
  title="Cost per request"
  data={records}
  pricing={pricing}
/>
```

| Prop | Description |
| --- | --- |
| `metric` | `cost` `tokens` `inputTokens` `outputTokens` `latency` `ttft` |
| `bins` | Number of bins (default 24) |
| `log` | Log-scale bins (default on for cost and tokens) |
| `markers` | Percentile lines (default `[50, 95]`) |

### LatencyChart

p50 / p95 / p99 latency (or time to first token) per bucket, with an optional target line.

![LatencyChart](docs/images/latency.png)

```tsx
<LatencyChart
  title="Latency"
  data={records}
  granularity="day"
  target={{ value: 15_000, label: "SLO 15 s" }}
/>
```

| Prop | Description |
| --- | --- |
| `metric` | `"latency"` or `"ttft"` |
| `percentiles` | Default `[50, 95, 99]`, max 4 |
| `target` | `{ value, label }` dashed SLO line |

### UnitCostChart

Unit economics: blended cost per 1M tokens (or per request), overall or per model.

![UnitCostChart](docs/images/unit-cost.png)

```tsx
<UnitCostChart
  title="Cost per 1M tokens"
  data={records}
  pricing={pricing}
  by="model"
/>
```

| Prop | Description |
| --- | --- |
| `metric` | `"perMillion"` (default) or `"perRequest"` |
| `by` | One line per model or tag (max 4) |

### ModelComparisonChart

Cost vs speed per model. Bottom-left is cheap and fast.

![ModelComparisonChart](docs/images/model-comparison.png)

```tsx
<ModelComparisonChart
  title="Cost vs latency"
  data={records}
  pricing={pricing}
/>
```

| Prop | Description |
| --- | --- |
| `x` | `"costPerRequest"` or `"costPerMillion"` |
| `y` | `"latencyP50"` `"latencyP95"` `"ttftP50"` |
| `limit` | Max models, by request count (default 8) |

### UsageHeatmap

A GitHub-style calendar of daily tokens, cost or requests.

![UsageHeatmap](docs/images/heatmap.png)

```tsx
<UsageHeatmap
  title="Daily tokens, last 6 months"
  data={history}
  pricing={pricing}
/>
```

| Prop | Description |
| --- | --- |
| `metric` | `tokens` `cost` `requests` |
| `start, end` | Range (default: the data, up to ~1 year) |
| `cellSize` | Fixed cell size in px |

### Sparkline

A tiny trend line for tables and custom tiles.

![Sparkline](docs/images/sparkline.png)

```tsx
const daily = bucketByTime(records, { pricing }).map((b) => b.cost);

<Sparkline values={daily} width={160} height={36} area />
```

| Prop | Description |
| --- | --- |
| `values` | Numbers to plot |
| `width, height, color, area` | Appearance |

### UsageDashboard

The main charts together on one page. Use it as-is or as a starting point.

![UsageDashboard](docs/images/dashboard.png)

```tsx
<UsageDashboard
  data={records}
  previous={lastMonth}
  pricing={pricing}
  budget={{ amount: 400, periodStart: Date.UTC(2026, 10, 1), periodEnd: Date.UTC(2026, 11, 1) }}
/>
```

| Prop | Description |
| --- | --- |
| `data, pricing, previous` | As above |
| `budget` | `{ amount, periodStart, periodEnd, now? }` adds the gauge |
| `granularity` | Bucket size for the time charts |

## Data helpers

Everything the charts use is exported, from `tokencharts` or dependency-free from `tokencharts/core`:

| Function | What it does |
| --- | --- |
| `normalizeUsage(raw, format?)` / `detectUsageFormat(raw)` | Any provider's usage → `TokenUsage` |
| `computeCost(usage, pricing)` / `costBreakdown(usage, pricing)` | Cost, total or per token type |
| `findPricing(table, model)` / `recordCost(record, table)` / `withCosts(records, table)` | Price lookup and filling in costs |
| `cacheSavings(usage, pricing)` | Money saved by prompt caching (minus the cache-write premium) |
| `summarize(records, pricing)` | Totals, cost per request, cost per 1M tokens, cache hit rate, p50/p95 latency |
| `bucketByTime(records, { granularity, pricing, start, end })` | Time buckets with usage, cost, requests, latencies |
| `groupBy(records, by, pricing)` / `topGroups(groups, limit)` | Per model / tag, with “Other” folding |
| `filterRange(records, { start, end })` | Records in a time range |
| `projectSpend(spent, periodStart, periodEnd, now)` | Straight-line end-of-period forecast |
| `percentile(values, p)` / `histogram(values, bins, { log })` | Distribution helpers |
| `formatTokens` / `formatCost` / `formatDuration` / `formatPercent` | Formatters tuned for LLM numbers (e.g. `$0.00042`, `1.2M`) |

## Theming and dark mode

Charts render correctly without any CSS. To get dark mode and theme variables, import the stylesheet:

```ts
import "tokencharts/styles.css";
```

It follows the OS setting, and you can force a mode with `<html data-theme="dark">` or `"light"`. Override any variable to match your brand:

```css
:root {
  --tc-font: "Inter", sans-serif;
  --tc-series-1: #6d28d9;   /* first categorical colour */
  --tc-surface: #fff;       /* chart background, used for gaps between marks */
}
```

![Dashboard in dark mode](docs/images/dashboard-dark.png)

The default palette was checked with a colour-vision-deficiency validator in both modes. Colour follows the entity, not its rank: a model keeps its colour when filters change. Use `colors={{ "my-model": "#hex" }}` to pin colours across charts.

## Accessibility

- Every chart is a `<figure>` with an accessible name. It also includes a visually hidden data table, so screen readers can read every value.
- **Keyboard:** Tab to a chart, then use ←/→ to move between points, Home/End to jump, and Esc to close the tooltip.
- Status is never shown by colour alone: meters pair colour with an icon and a label.

## SSR and Next.js

The bundles start with `"use client"`, so you can import charts straight into App Router pages. Charts render on the server at their `width` (or 640px) and then fill their container on the client.

## Development

```bash
npm install
npm test             # unit tests for the data layer
npm run build        # ESM + CJS + types into dist/
npm run screenshots  # re-render docs/images from scripts/examples.tsx
npm run build:site   # rebuild the demo website in docs/
npm run readme       # regenerate this README
```

## License

[MIT](LICENSE) © 2026 Himanshu Bhardwaj
