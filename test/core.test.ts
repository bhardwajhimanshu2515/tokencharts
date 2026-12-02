import { describe, expect, it } from "vitest";
import {
  bucketByTime,
  cacheSavings,
  computeCost,
  detectUsageFormat,
  findPricing,
  formatCost,
  formatDuration,
  formatTokens,
  groupBy,
  histogram,
  normalizeUsage,
  percentile,
  projectSpend,
  summarize,
  topGroups,
  totalTokens,
  type UsageRecord,
} from "../src/core";

describe("normalizeUsage", () => {
  it("OpenAI chat: splits cached input and reasoning out of the totals", () => {
    const u = normalizeUsage({
      prompt_tokens: 1000,
      completion_tokens: 500,
      total_tokens: 1500,
      prompt_tokens_details: { cached_tokens: 400 },
      completion_tokens_details: { reasoning_tokens: 200 },
    });
    expect(u).toEqual({ input: 600, cachedInput: 400, cacheWrite: 0, output: 300, reasoning: 200 });
    expect(totalTokens(u)).toBe(1500);
  });

  it("OpenAI responses", () => {
    const raw = {
      input_tokens: 2000,
      input_tokens_details: { cached_tokens: 1500 },
      output_tokens: 900,
      output_tokens_details: { reasoning_tokens: 600 },
      total_tokens: 2900,
    };
    expect(detectUsageFormat(raw)).toBe("openai-responses");
    expect(normalizeUsage(raw)).toEqual({ input: 500, cachedInput: 1500, cacheWrite: 0, output: 300, reasoning: 600 });
  });

  it("Anthropic: input excludes cache read/write", () => {
    const u = normalizeUsage({
      input_tokens: 50,
      cache_read_input_tokens: 10000,
      cache_creation_input_tokens: 2000,
      output_tokens: 700,
    });
    expect(u).toEqual({ input: 50, cachedInput: 10000, cacheWrite: 2000, output: 700, reasoning: 0 });
  });

  it("Anthropic without cache fields", () => {
    expect(detectUsageFormat({ input_tokens: 1, output_tokens: 2 })).toBe("anthropic");
  });

  it("Gemini: prompt includes cached content, thoughts separate", () => {
    const u = normalizeUsage({
      promptTokenCount: 3000,
      cachedContentTokenCount: 1000,
      candidatesTokenCount: 400,
      thoughtsTokenCount: 250,
      totalTokenCount: 3650,
    });
    expect(u).toEqual({ input: 2000, cachedInput: 1000, cacheWrite: 0, output: 400, reasoning: 250 });
    expect(totalTokens(u)).toBe(3650);
  });

  it("AI SDK v6 nested details", () => {
    const u = normalizeUsage({
      inputTokens: 1200,
      inputTokenDetails: { noCacheTokens: 200, cacheReadTokens: 900, cacheWriteTokens: 100 },
      outputTokens: 300,
      outputTokenDetails: { textTokens: 100, reasoningTokens: 200 },
      totalTokens: 1500,
    });
    expect(u).toEqual({ input: 200, cachedInput: 900, cacheWrite: 100, output: 100, reasoning: 200 });
  });

  it("AI SDK v5 flat fields", () => {
    const u = normalizeUsage({ inputTokens: 1000, cachedInputTokens: 300, outputTokens: 500, reasoningTokens: 100 });
    expect(u).toEqual({ input: 700, cachedInput: 300, cacheWrite: 0, output: 400, reasoning: 100 });
  });

  it("Bedrock converse", () => {
    const raw = { inputTokens: 10, outputTokens: 20, cacheReadInputTokens: 30, cacheWriteInputTokens: 40 };
    expect(detectUsageFormat(raw)).toBe("bedrock");
    expect(normalizeUsage(raw)).toEqual({ input: 10, cachedInput: 30, cacheWrite: 40, output: 20, reasoning: 0 });
  });

  it("garbage in, zeros out", () => {
    expect(totalTokens(normalizeUsage(null))).toBe(0);
    expect(totalTokens(normalizeUsage({ foo: 1 }))).toBe(0);
  });
});

const pricing = {
  "gpt-x": { input: 2, cachedInput: 0.5, output: 8 },
  claude: { input: 3, cachedInput: 0.3, cacheWrite: 3.75, output: 15 },
  "*": { input: 1, output: 1 },
};

describe("cost", () => {
  it("prices every token kind per 1M", () => {
    const c = computeCost({ input: 1e6, cachedInput: 1e6, cacheWrite: 0, output: 1e6, reasoning: 1e6 }, pricing["gpt-x"]);
    expect(c).toBeCloseTo(2 + 0.5 + 8 + 8);
  });

  it("finds pricing by exact id, longest prefix, then wildcard", () => {
    expect(findPricing(pricing, "gpt-x")).toBe(pricing["gpt-x"]);
    expect(findPricing(pricing, "claude-sonnet")).toBe(pricing.claude);
    expect(findPricing(pricing, "mystery")).toBe(pricing["*"]);
  });

  it("cache savings subtracts the cache-write premium", () => {
    const s = cacheSavings({ input: 0, cachedInput: 1e6, cacheWrite: 1e6, output: 0, reasoning: 0 }, pricing.claude);
    expect(s).toBeCloseTo(2.7 - 0.75);
  });
});

const day = (d: number, h = 12) => new Date(Date.UTC(2026, 10, d, h));
const rec = (d: number, model: string, input: number, output: number, latencyMs?: number): UsageRecord => ({
  timestamp: day(d),
  model,
  usage: { input, cachedInput: 0, cacheWrite: 0, output, reasoning: 0 },
  latencyMs,
});

describe("aggregate", () => {
  const records = [rec(1, "gpt-x", 1e6, 0, 100), rec(1, "claude", 1e6, 0, 300), rec(3, "gpt-x", 0, 1e6, 200)];

  it("buckets by day and fills gaps", () => {
    const b = bucketByTime(records, { pricing });
    expect(b.map((x) => x.start.getUTCDate())).toEqual([1, 2, 3]);
    expect(b[0]!.cost).toBeCloseTo(5);
    expect(b[1]!.requests).toBe(0);
    expect(b[2]!.cost).toBeCloseTo(8);
  });

  it("groups by model sorted by cost", () => {
    const g = groupBy(records, "model", pricing);
    expect(g.map((x) => x.key)).toEqual(["gpt-x", "claude"]);
    expect(g[0]!.cost).toBeCloseTo(10);
  });

  it("folds extra groups into Other", () => {
    const many = Array.from({ length: 10 }, (_, i) => rec(1, `m${i}`, (10 - i) * 1000, 0));
    const g = topGroups(groupBy(many, "model", pricing), 4);
    expect(g).toHaveLength(4);
    expect(g[3]!.key).toBe("Other");
    expect(g[3]!.requests).toBe(7);
  });

  it("summarizes", () => {
    const s = summarize(records, pricing);
    expect(s.requests).toBe(3);
    expect(s.cost).toBeCloseTo(13);
    expect(s.p50LatencyMs).toBe(200);
  });

  it("percentile interpolates", () => {
    expect(percentile([1, 2, 3, 4], 50)).toBe(2.5);
    expect(Number.isNaN(percentile([], 50))).toBe(true);
  });

  it("projects spend linearly", () => {
    const p = projectSpend(100, day(1, 0), day(31, 0), day(11, 0));
    expect(p.elapsed).toBeCloseTo(1 / 3);
    expect(p.projected).toBeCloseTo(300);
    expect(p.dailyRate).toBeCloseTo(10);
  });

  it("histogram counts every value once", () => {
    const h = histogram([1, 2, 3, 4, 100], 5);
    expect(h.reduce((a, b) => a + b.count, 0)).toBe(5);
  });
});

describe("format", () => {
  it("tokens", () => {
    expect(formatTokens(950)).toBe("950");
    expect(formatTokens(9_999)).toBe("9,999");
    expect(formatTokens(12_400)).toBe("12.4K");
    expect(formatTokens(1_250_000)).toBe("1.3M");
    expect(formatTokens(2_000_000)).toBe("2M");
  });
  it("cost", () => {
    expect(formatCost(12.5)).toBe("$12.50");
    expect(formatCost(0.00042)).toBe("$0.00042");
    expect(formatCost(0.031)).toBe("$0.031");
    expect(formatCost(48_200)).toBe("$48.2K");
    expect(formatCost(0)).toBe("$0.00");
  });
  it("duration", () => {
    expect(formatDuration(850)).toBe("850 ms");
    expect(formatDuration(1530)).toBe("1.53 s");
  });
});
