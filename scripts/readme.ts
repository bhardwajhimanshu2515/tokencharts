// Generates README.md. Chart sections come from scripts/examples.tsx — the same
// code that renders the screenshots — so docs and pictures never drift apart.
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { examples } from "./examples";

const root = resolve(import.meta.dirname, "..");
const REPO = "https://github.com/bhardwajhimanshu2515/tokencharts";
const DEMO = "https://bhardwajhimanshu2515.github.io/tokencharts/";
const img = (id: string) => `docs/images/${id}.png`;

const PROPS: Record<string, Array<[string, string]>> = {
  "usage-summary": [
    ["data, pricing", "Records and prices"],
    ["previous", "Records for the comparison period; enables deltas"],
    ["metrics", '`cost` `tokens` `requests` `avgCostPerRequest` `costPerMillion` `cacheHitRate` `p50Latency` `p95Latency`'],
    ["sparkline", 'Bucket size for the trend lines, or `false`'],
    ["compareLabel", 'Text after the delta, e.g. "vs last month"'],
  ],
  "token-usage": [
    ["granularity", '`"minute" | "hour" | "day" | "week" | "month"` (UTC)'],
    ["kinds", "Which token types to stack (default: all with data)"],
    ["labels", 'Rename token types, e.g. `{ output: "Completion" }`'],
    ["start, end", "Force the range; empty buckets are filled"],
  ],
  "cost-over-time": [
    ["stackBy", '`"model"`, `"tag:team"`, `"tag:user"`… or `(record) => string`'],
    ["limit", "Max groups before folding into “Other” (≤ 8)"],
    ["colors", "Pin colours to keys across charts"],
    ["budget", "Dashed reference line"],
  ],
  "cost-cumulative": [
    ["cumulative", "Running total instead of per-bucket spend"],
    ["budget", "Budget for the period"],
    ["periodEnd", "Draws the forecast to this date; turns ⚠ when it crosses the budget"],
  ],
  "cost-by-model": [
    ["by", '`"model"` (default), `"tag:<name>"`, or a function'],
    ["metric", "`cost` `tokens` `requests` `costPerRequest` `latencyP50` `latencyP95`"],
    ["limit", "Max bars (default 8)"],
  ],
  "token-breakdown": [
    ["data + pricing", "Aggregate breakdown"],
    ["usage + model + pricing", "Or one call's raw `usage` object, any provider"],
    ["rows", '`["tokens", "cost"]` by default when prices are known'],
  ],
  "budget-gauge": [
    ["budget", "Amount for the period"],
    ["spent", "Spend so far (or pass `data` + `pricing`)"],
    ["periodStart, periodEnd, now", "Enables the forecast marker"],
    ["thresholds", "Alert ticks as fractions (default `[0.5, 0.75, 0.9]`)"],
  ],
  "context-window": [
    ["limit", "Context window size in tokens"],
    ["segments", "`{ label, tokens, color? }[]` — what fills the window"],
    ["usage", "Or the last call's raw `usage`; input tokens count as context"],
    ["reserveOutput", "Tokens kept free for the reply"],
    ["warnAt", "Fraction where it turns to a warning (default 0.75)"],
  ],
  "rate-limits": [
    ["limits", "`{ label, used, limit, resetsInMs?, format? }[]`"],
    ["warnAt", "Fraction where a meter turns to a warning (default 0.75)"],
  ],
  "cache-efficiency": [["data, pricing", "Savings are computed from your cache read/write prices"]],
  "cost-histogram": [
    ["metric", "`cost` `tokens` `inputTokens` `outputTokens` `latency` `ttft`"],
    ["bins", "Number of bins (default 24)"],
    ["log", "Log-scale bins (default on for cost and tokens)"],
    ["markers", "Percentile lines (default `[50, 95]`)"],
  ],
  latency: [
    ["metric", '`"latency"` or `"ttft"`'],
    ["percentiles", "Default `[50, 95, 99]`, max 4"],
    ["target", "`{ value, label }` dashed SLO line"],
  ],
  "unit-cost": [
    ["metric", '`"perMillion"` (default) or `"perRequest"`'],
    ["by", "One line per model or tag (max 4)"],
  ],
  "model-comparison": [
    ["x", '`"costPerRequest"` or `"costPerMillion"`'],
    ["y", '`"latencyP50"` `"latencyP95"` `"ttftP50"`'],
    ["limit", "Max models, by request count (default 8)"],
  ],
  heatmap: [
    ["metric", "`tokens` `cost` `requests`"],
    ["start, end", "Range (default: the data, up to ~1 year)"],
    ["cellSize", "Fixed cell size in px"],
  ],
  sparkline: [
    ["values", "Numbers to plot"],
    ["width, height, color, area", "Appearance"],
  ],
  dashboard: [
    ["data, pricing, previous", "As above"],
    ["budget", "`{ amount, periodStart, periodEnd, now? }` adds the gauge"],
    ["granularity", "Bucket size for the time charts"],
  ],
};

const toc = examples.map((e) => `[${e.title.split(" — ")[0]}](#${anchor(e.title)})`);
const uniqToc = [...new Set(toc)].join(" · ");

function anchor(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s/g, "-");
}

const chartSections = examples
  .map((e) => {
    const props = PROPS[e.id];
    const hover = e.hover ? `\n\n<details><summary>Hover / keyboard tooltip</summary>\n\n![${e.title} with tooltip](${img(`${e.id}-hover`)})\n\n</details>` : "";
    return `### ${e.title}

${e.blurb}

![${e.title}](${img(e.id)})${hover}

\`\`\`tsx
${e.code}
\`\`\`
${props ? `\n| Prop | Description |\n| --- | --- |\n${props.map(([k, v]) => `| \`${k}\` | ${v} |`).join("\n")}\n` : ""}`;
  })
  .join("\n");

const readme = `# tokencharts

**React charts for LLM token usage and cost.**

Token stacks, spend over time, cost by model, budgets, context windows, rate limits, prompt-cache savings, latency percentiles and more. Pass in the \`usage\` object you already get back from OpenAI, Anthropic, Gemini, Bedrock or the Vercel AI SDK.

- **Made for LLM data.** Splits fresh input, cache reads, cache writes, output and reasoning tokens correctly for every provider. You no longer have to remember which totals include what.
- **Cost math included.** Per-model pricing with prefix matching, cache savings, unit cost, spend forecasts and budget burn.
- **No chart library.** Plain SVG + React. Works with SSR, Next.js App Router, light and dark mode, keyboard and screen readers.
- **Framework-free core.** All the data helpers live in \`tokencharts/core\` with zero dependencies, for use on the server or in other UI libraries.

**[Live demo →](${DEMO})**

![UsageDashboard](${img("dashboard")})

## Contents

[Install](#install) · [Quick start](#quick-start) · [Your data](#your-data) · [Charts](#charts) · [Data helpers](#data-helpers) · [Theming](#theming-and-dark-mode) · [Accessibility](#accessibility) · [License](#license)

Charts: ${uniqToc}

## Install

\`\`\`bash
npm install tokencharts
\`\`\`

React 17 or newer is the only peer dependency.

## Quick start

\`\`\`tsx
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
\`\`\`

> The prices in this README and the demo are placeholders. Use your provider's current price list.

## Your data

Every chart takes \`data: UsageRecord[]\`:

\`\`\`ts
interface UsageRecord {
  timestamp: Date | string | number;
  model: string;
  usage: TokenUsage;            // see below
  cost?: number;                // if you already know it; otherwise computed from \`pricing\`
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
\`\`\`

### From any provider: \`normalizeUsage\`

Each provider counts tokens differently. For example, OpenAI's \`prompt_tokens\` already include cached tokens, but Anthropic's \`input_tokens\` don't. \`normalizeUsage\` detects the shape and returns clean, non-overlapping parts:

\`\`\`ts
import { normalizeUsage } from "tokencharts";

normalizeUsage(openaiChatCompletion.usage);   // prompt_tokens, *_details.cached_tokens / reasoning_tokens
normalizeUsage(openaiResponse.usage);         // input_tokens, input_tokens_details, output_tokens_details
normalizeUsage(anthropicMessage.usage);       // input_tokens, cache_read_input_tokens, cache_creation_input_tokens
normalizeUsage(geminiResponse.usageMetadata); // promptTokenCount, cachedContentTokenCount, thoughtsTokenCount
normalizeUsage(bedrockConverse.usage);        // inputTokens, cacheReadInputTokens, cacheWriteInputTokens
normalizeUsage(aiSdkResult.usage);            // AI SDK v5 flat fields and v6+ inputTokenDetails / outputTokenDetails
\`\`\`

All time bucketing is in **UTC**, matching provider dashboards.

## Charts

All charts accept \`width\` (omit to fill the parent), \`height\`, \`title\`, \`subtitle\`, \`className\`, \`style\`, \`ariaLabel\` and \`hideLegend\`. Cost charts accept \`currency\` and \`locale\`.

The snippets below use generated demo data: \`records\` (this month), \`lastMonth\`, \`history\` (6 months) and \`pricing\`.

${chartSections}
## Data helpers

Everything the charts use is exported, from \`tokencharts\` or dependency-free from \`tokencharts/core\`:

| Function | What it does |
| --- | --- |
| \`normalizeUsage(raw, format?)\` / \`detectUsageFormat(raw)\` | Any provider's usage → \`TokenUsage\` |
| \`computeCost(usage, pricing)\` / \`costBreakdown(usage, pricing)\` | Cost, total or per token type |
| \`findPricing(table, model)\` / \`recordCost(record, table)\` / \`withCosts(records, table)\` | Price lookup and filling in costs |
| \`cacheSavings(usage, pricing)\` | Money saved by prompt caching (minus the cache-write premium) |
| \`summarize(records, pricing)\` | Totals, cost per request, cost per 1M tokens, cache hit rate, p50/p95 latency |
| \`bucketByTime(records, { granularity, pricing, start, end })\` | Time buckets with usage, cost, requests, latencies |
| \`groupBy(records, by, pricing)\` / \`topGroups(groups, limit)\` | Per model / tag, with “Other” folding |
| \`filterRange(records, { start, end })\` | Records in a time range |
| \`projectSpend(spent, periodStart, periodEnd, now)\` | Straight-line end-of-period forecast |
| \`percentile(values, p)\` / \`histogram(values, bins, { log })\` | Distribution helpers |
| \`formatTokens\` / \`formatCost\` / \`formatDuration\` / \`formatPercent\` | Formatters tuned for LLM numbers (e.g. \`$0.00042\`, \`1.2M\`) |

## Theming and dark mode

Charts render correctly without any CSS. To get dark mode and theme variables, import the stylesheet:

\`\`\`ts
import "tokencharts/styles.css";
\`\`\`

It follows the OS setting, and you can force a mode with \`<html data-theme="dark">\` or \`"light"\`. Override any variable to match your brand:

\`\`\`css
:root {
  --tc-font: "Inter", sans-serif;
  --tc-series-1: #6d28d9;   /* first categorical colour */
  --tc-surface: #fff;       /* chart background, used for gaps between marks */
}
\`\`\`

![Dashboard in dark mode](${img("dashboard-dark")})

The default palette was checked with a colour-vision-deficiency validator in both modes. Colour follows the entity, not its rank: a model keeps its colour when filters change. Use \`colors={{ "my-model": "#hex" }}\` to pin colours across charts.

## Accessibility

- Every chart is a \`<figure>\` with an accessible name. It also includes a visually hidden data table, so screen readers can read every value.
- **Keyboard:** Tab to a chart, then use ←/→ to move between points, Home/End to jump, and Esc to close the tooltip.
- Status is never shown by colour alone: meters pair colour with an icon and a label.

## SSR and Next.js

The bundles start with \`"use client"\`, so you can import charts straight into App Router pages. Charts render on the server at their \`width\` (or 640px) and then fill their container on the client.

## Development

\`\`\`bash
npm install
npm test             # unit tests for the data layer
npm run build        # ESM + CJS + types into dist/
npm run screenshots  # re-render docs/images from scripts/examples.tsx
npm run build:site   # rebuild the demo website in docs/
npm run readme       # regenerate this README
\`\`\`

## License

[MIT](LICENSE) © 2026 Himanshu Bhardwaj
`;

writeFileSync(resolve(root, "README.md"), readme);
console.log("README.md written");
