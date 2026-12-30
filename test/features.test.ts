import { describe, expect, it } from "vitest";
import {
  comparePeriods,
  detectSpikes,
  findSpikes,
  fromOtelSpans,
  fromOtelTrace,
  layoutTrace,
  previousRange,
  shiftRecords,
  simulateCost,
  throughput,
  traceToRecords,
  wasteSummary,
  type PricingTable,
  type TraceSpan,
  type UsageRecord,
} from "../src/core";

const pricing: PricingTable = {
  big: { input: 10, cachedInput: 1, output: 30 },
  small: { input: 1, cachedInput: 0.1, output: 3 },
};
const u = (input: number, output: number, cachedInput = 0) => ({ input, cachedInput, cacheWrite: 0, output, reasoning: 0 });
const DAY = 86_400_000;
const t0 = Date.UTC(2026, 0, 1);

describe("spikes", () => {
  it("flags a jump against a noisy baseline and ignores normal wiggle", () => {
    const vals = [10, 11, 9, 10, 12, 10, 11, 40, 10, 11];
    const s = findSpikes(vals);
    expect(s.map((x) => x.index)).toEqual([7]);
    expect(s[0]!.expected).toBe(10);
    expect(s[0]!.ratio).toBe(4);
  });
  it("needs history before flagging", () => {
    expect(findSpikes([1, 100])).toEqual([]);
  });
  it("detectSpikes names the driving model", () => {
    const recs: UsageRecord[] = [];
    for (let d = 0; d < 10; d++) {
      recs.push({ timestamp: t0 + d * DAY, model: "small", usage: u(1_000_000, 0) });
      recs.push({ timestamp: t0 + d * DAY, model: "big", usage: u(d === 8 ? 1_000_000 : 100_000, 0) });
    }
    const s = detectSpikes(recs, { pricing });
    expect(s).toHaveLength(1);
    expect(s[0]!.start.getTime()).toBe(t0 + 8 * DAY);
    expect(s[0]!.driver?.key).toBe("big");
    expect(s[0]!.value).toBeCloseTo(11);
  });
});

describe("period comparison", () => {
  it("previousRange and shiftRecords", () => {
    const r = previousRange(t0 + 10 * DAY, t0 + 20 * DAY);
    expect(r.start.getTime()).toBe(t0);
    expect(r.end.getTime()).toBe(t0 + 10 * DAY);
    expect(Number(shiftRecords([{ timestamp: t0, model: "x", usage: u(1, 1) }], DAY)[0]!.timestamp)).toBe(t0 + DAY);
  });
  it("comparePeriods gives relative change", () => {
    const c = comparePeriods(
      [{ timestamp: t0, model: "big", usage: u(200_000, 0) }],
      [{ timestamp: t0, model: "big", usage: u(100_000, 0) }],
      pricing,
    );
    expect(c.change.cost).toBeCloseTo(1);
    expect(c.change.tokens).toBeCloseTo(1);
  });
});

describe("waste", () => {
  it("adds up billed failures by reason and retries separately", () => {
    const w = wasteSummary(
      [
        { timestamp: t0, model: "big", usage: u(100_000, 0), cost: 1 },
        { timestamp: t0, model: "big", usage: u(0, 0), cost: 2, status: "error" },
        { timestamp: t0, model: "big", usage: u(0, 0), cost: 3, status: "truncated" },
        { timestamp: t0, model: "big", usage: u(0, 0), cost: 4, attempt: 2 },
      ],
      pricing,
    );
    expect(w.totalCost).toBe(10);
    expect(w.wastedCost).toBe(5);
    expect(w.wasteRate).toBe(0.5);
    expect(w.byReason.error.cost).toBe(2);
    expect(w.byReason.cancelled.requests).toBe(0);
    expect(w.retries.cost).toBe(4);
  });
  it("throughput uses time after the first token", () => {
    expect(throughput({ timestamp: t0, model: "x", usage: u(10, 100), latencyMs: 2500, ttftMs: 500 })).toBe(50);
    expect(throughput({ timestamp: t0, model: "x", usage: u(10, 100) })).toBeNaN();
  });
});

describe("simulateCost", () => {
  const recs: UsageRecord[] = [
    { timestamp: t0, model: "big", usage: u(1_000_000, 0) }, // $10
    { timestamp: t0, model: "small", usage: u(1_000_000, 0) }, // $1
  ];
  it("switching a share of traffic", () => {
    const r = simulateCost(recs, pricing, { switchModel: { big: "small" }, share: 0.5 });
    expect(r.baseline).toBeCloseTo(11);
    expect(r.simulated).toBeCloseTo(5 + 0.5 + 1);
    expect(r.savings).toBeCloseTo(4.5);
    expect(r.byModel.find((m) => m.model === "small")!.simulated).toBeCloseTo(1.5);
  });
  it("raising the cache hit rate", () => {
    const r = simulateCost(recs, pricing, { cacheHitRate: 0.5 });
    // big: 0.5M * 10 + 0.5M * 1 = 5.5 ; small: 0.5 + 0.05
    expect(r.simulated).toBeCloseTo(6.05);
  });
  it("reports models without a price and keeps their cost", () => {
    const r = simulateCost(recs, pricing, { switchModel: { big: "mystery" } });
    expect(r.missingPricing).toEqual(["mystery"]);
    expect(r.simulated).toBeCloseTo(11);
  });
});

describe("traces", () => {
  const spans: TraceSpan[] = [
    { id: "a", name: "agent", kind: "agent", start: 0, end: 1000 },
    { id: "b", parentId: "a", name: "plan", model: "big", usage: u(100_000, 10_000), start: 0, end: 400 },
    { id: "c", parentId: "a", name: "search", kind: "tool", start: 400, end: 700 },
    { id: "d", parentId: "a", name: "answer", model: "small", usage: u(100_000, 0), start: 700, end: 1000, status: "error" },
  ];
  it("lays out depth-first with subtree totals", () => {
    const l = layoutTrace(spans, pricing);
    expect(l.rows.map((r) => [r.span.id, r.depth])).toEqual([["a", 0], ["b", 1], ["c", 1], ["d", 1]]);
    expect(l.rows[0]!.totalCost).toBeCloseTo(1 + 0.3 + 0.1);
    expect(l.llmCalls).toBe(2);
    expect(l.toolCalls).toBe(1);
    expect(l.errors).toBe(1);
    expect(l.durationMs).toBe(1000);
  });
  it("survives orphans and cycles", () => {
    const l = layoutTrace([
      { id: "x", parentId: "missing", name: "x", start: 0, end: 1 },
      { id: "p", parentId: "q", name: "p", start: 0, end: 1 },
      { id: "q", parentId: "p", name: "q", start: 0, end: 1 },
    ]);
    expect(l.rows).toHaveLength(3);
  });
  it("traceToRecords keeps the LLM calls", () => {
    expect(traceToRecords(spans).map((r) => r.model)).toEqual(["big", "small"]);
  });
});

describe("OpenTelemetry", () => {
  const otlp = {
    resourceSpans: [
      {
        resource: { attributes: [{ key: "service.name", value: { stringValue: "support-bot" } }] },
        scopeSpans: [
          {
            spans: [
              {
                traceId: "t1",
                spanId: "s1",
                name: "invoke_agent helper",
                startTimeUnixNano: "1767225600000000000",
                endTimeUnixNano: "1767225603000000000",
                attributes: [{ key: "gen_ai.operation.name", value: { stringValue: "invoke_agent" } }],
              },
              {
                traceId: "t1",
                spanId: "s2",
                parentSpanId: "s1",
                name: "chat gpt-4.1",
                startTimeUnixNano: "1767225600000000000",
                endTimeUnixNano: "1767225602500000000",
                attributes: [
                  { key: "gen_ai.operation.name", value: { stringValue: "chat" } },
                  { key: "gen_ai.provider.name", value: { stringValue: "openai" } },
                  { key: "gen_ai.request.model", value: { stringValue: "gpt-4.1" } },
                  { key: "gen_ai.usage.input_tokens", value: { intValue: "1000" } },
                  { key: "gen_ai.usage.cache_read.input_tokens", value: { intValue: 400 } },
                  { key: "gen_ai.usage.output_tokens", value: { intValue: "300" } },
                  { key: "gen_ai.usage.reasoning.output_tokens", value: { intValue: "100" } },
                  { key: "gen_ai.response.finish_reasons", value: { arrayValue: { values: [{ stringValue: "length" }] } } },
                  { key: "gen_ai.response.time_to_first_chunk", value: { doubleValue: 0.5 } },
                ],
              },
              {
                traceId: "t1",
                spanId: "s3",
                parentSpanId: "s1",
                name: "execute_tool",
                startTimeUnixNano: "1767225602500000000",
                endTimeUnixNano: "1767225603000000000",
                status: { code: 2 },
                attributes: [
                  { key: "gen_ai.operation.name", value: { stringValue: "execute_tool" } },
                  { key: "gen_ai.tool.name", value: { stringValue: "search_docs" } },
                ],
              },
            ],
          },
        ],
      },
    ],
  };

  it("reads GenAI semconv usage, splitting cache and reasoning out of the totals", () => {
    const [r, ...rest] = fromOtelSpans(otlp);
    expect(rest).toHaveLength(0);
    expect(r!.model).toBe("gpt-4.1");
    expect(r!.usage).toEqual({ input: 600, cachedInput: 400, cacheWrite: 0, output: 200, reasoning: 100 });
    expect(r!.latencyMs).toBe(2500);
    expect(r!.ttftMs).toBe(500);
    expect(r!.status).toBe("truncated");
    expect(r!.tags).toEqual({ provider: "openai", operation: "chat", service: "support-bot" });
    expect(Number(r!.timestamp)).toBe(1767225600000);
  });

  it("reads OpenInference and flat attribute objects", () => {
    const [r] = fromOtelSpans([
      {
        name: "llm",
        startTime: [1767225600, 0],
        endTime: [1767225601, 500_000_000],
        attributes: { "llm.model_name": "claude-sonnet-4", "llm.token_count.prompt": 50, "llm.token_count.completion": 20 },
      },
    ]);
    expect(r!.model).toBe("claude-sonnet-4");
    expect(r!.usage.input).toBe(50);
    expect(r!.latencyMs).toBe(1500);
  });

  it("fromOtelTrace keeps tools and agents with their kinds", () => {
    const spans = fromOtelTrace(otlp);
    expect(spans.map((s) => s.kind)).toEqual(["agent", "llm", "tool"]);
    expect(spans[2]!.name).toBe("execute_tool search_docs");
    expect(spans[2]!.status).toBe("error");
    expect(layoutTrace(spans).rows.map((r) => r.depth)).toEqual([0, 1, 1]);
  });
});
