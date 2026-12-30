import type { SpanKind, TraceSpan } from "./trace";
import type { CallStatus, TokenUsage, UsageRecord } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

/**
 * Anything span-shaped: an OTLP/JSON export (`{ resourceSpans: [...] }`), an
 * array of OTLP spans, OpenTelemetry JS `ReadableSpan`s, or plain objects with
 * `name`, `attributes`, and start/end times.
 */
export type OtelInput = Any;

export interface OtelOptions {
  /**
   * Extra attributes to copy into `tags`, as `{ tagName: "attribute.key" }`.
   * `provider`, `operation`, `agent` and `service` are added automatically when present.
   */
  tagAttributes?: Record<string, string>;
  /**
   * Whether the input token count already includes cache reads and writes, as the
   * GenAI semantic conventions and OpenInference specify. Default true.
   */
  inputIncludesCache?: boolean;
  /** Only keep spans of this trace. */
  traceId?: string;
}

interface FlatSpan {
  traceId?: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  start: number;
  end: number;
  attrs: Record<string, unknown>;
  error: boolean;
}

const num = (v: unknown): number | undefined => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return undefined;
};

function anyValue(v: Any): unknown {
  if (v == null || typeof v !== "object") return v;
  if ("stringValue" in v) return v.stringValue;
  if ("intValue" in v) return num(v.intValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("boolValue" in v) return v.boolValue;
  if ("arrayValue" in v) return (v.arrayValue?.values ?? []).map(anyValue);
  return v;
}

function attrsOf(a: Any): Record<string, unknown> {
  if (!a) return {};
  if (Array.isArray(a)) return Object.fromEntries(a.map((kv: Any) => [kv.key, anyValue(kv.value)]));
  return a;
}

/** Nanosecond strings, [sec, nanos] tuples, Dates, ISO strings or epoch ms → epoch ms. */
function timeMs(...candidates: unknown[]): number | undefined {
  for (const c of candidates) {
    if (c == null) continue;
    if (Array.isArray(c) && c.length === 2) return Number(c[0]) * 1000 + Number(c[1]) / 1e6;
    if (c instanceof Date) return c.getTime();
    if (typeof c === "bigint") return Number(c) / 1e6;
    if (typeof c === "string" && /^\d{16,}$/.test(c)) return Number(c.slice(0, -6)) + Number(c.slice(-6)) / 1e6;
    const n = num(c);
    if (n != null) return n > 1e15 ? n / 1e6 : n; // nanoseconds if absurdly large
    if (typeof c === "string") {
      const t = Date.parse(c);
      if (!Number.isNaN(t)) return t;
    }
  }
  return undefined;
}

function flatten(input: OtelInput): FlatSpan[] {
  const raw: Array<{ span: Any; resource: Record<string, unknown> }> = [];
  const push = (span: Any, resource: Record<string, unknown> = {}) => raw.push({ span, resource });
  const list = Array.isArray(input) ? input : [input];
  for (const item of list) {
    if (item?.resourceSpans) {
      for (const rs of item.resourceSpans) {
        const res = attrsOf(rs.resource?.attributes);
        for (const ss of rs.scopeSpans ?? rs.instrumentationLibrarySpans ?? []) for (const s of ss.spans ?? []) push(s, res);
      }
    } else if (item?.scopeSpans) {
      const res = attrsOf(item.resource?.attributes);
      for (const ss of item.scopeSpans) for (const s of ss.spans ?? []) push(s, res);
    } else if (item) push(item, attrsOf(item.resource?.attributes));
  }
  return raw.map(({ span: s, resource }, i) => {
    const ctx = typeof s.spanContext === "function" ? s.spanContext() : s.context ?? {};
    const start = timeMs(s.startTimeUnixNano, s.startTime, s.start_time, s.start) ?? 0;
    const end = timeMs(s.endTimeUnixNano, s.endTime, s.end_time, s.end) ?? start;
    const code = s.status?.code;
    return {
      traceId: s.traceId ?? ctx.traceId ?? ctx.trace_id,
      spanId: String(s.spanId ?? ctx.spanId ?? ctx.span_id ?? s.id ?? `span-${i}`),
      parentSpanId: s.parentSpanId ?? s.parentSpanContext?.spanId ?? s.parent_id ?? s.parentId ?? undefined,
      name: String(s.name ?? "span"),
      start,
      end,
      attrs: { ...resource, ...attrsOf(s.attributes) },
      error: code === 2 || code === "ERROR" || code === "STATUS_CODE_ERROR",
    };
  });
}

const first = (a: Record<string, unknown>, keys: string[]): number | undefined => {
  for (const k of keys) {
    const v = num(a[k]);
    if (v != null) return v;
  }
  return undefined;
};
const str = (a: Record<string, unknown>, keys: string[]): string | undefined => {
  for (const k of keys) if (typeof a[k] === "string" && a[k]) return a[k] as string;
  return undefined;
};

const K = {
  input: ["gen_ai.usage.input_tokens", "gen_ai.usage.prompt_tokens", "llm.token_count.prompt"],
  output: ["gen_ai.usage.output_tokens", "gen_ai.usage.completion_tokens", "llm.token_count.completion"],
  cacheRead: ["gen_ai.usage.cache_read.input_tokens", "gen_ai.usage.cache_read_input_tokens", "llm.token_count.prompt_details.cache_read"],
  cacheWrite: ["gen_ai.usage.cache_creation.input_tokens", "gen_ai.usage.cache_creation_input_tokens", "llm.token_count.prompt_details.cache_write"],
  reasoning: ["gen_ai.usage.reasoning.output_tokens", "gen_ai.usage.reasoning_tokens", "llm.token_count.completion_details.reasoning"],
  model: ["gen_ai.response.model", "gen_ai.request.model", "llm.model_name"],
  cost: ["gen_ai.usage.cost", "llm.cost.total"],
};

function usageOf(a: Record<string, unknown>, opts: OtelOptions): TokenUsage | undefined {
  const inp = first(a, K.input);
  const out = first(a, K.output);
  if (inp == null && out == null) return undefined;
  const cachedInput = first(a, K.cacheRead) ?? 0;
  const cacheWrite = first(a, K.cacheWrite) ?? 0;
  const reasoning = first(a, K.reasoning) ?? 0;
  const input = opts.inputIncludesCache === false ? (inp ?? 0) : Math.max(0, (inp ?? 0) - cachedInput - cacheWrite);
  return { input, cachedInput, cacheWrite, output: Math.max(0, (out ?? 0) - reasoning), reasoning };
}

function statusOf(s: FlatSpan): CallStatus {
  if (s.error) return "error";
  const fr = s.attrs["gen_ai.response.finish_reasons"];
  const reasons = Array.isArray(fr) ? fr.map(String) : typeof fr === "string" ? [fr] : [];
  return reasons.some((r) => r === "length" || r === "max_tokens" || r === "MAX_TOKENS") ? "truncated" : "ok";
}

function tagsOf(a: Record<string, unknown>, opts: OtelOptions): Record<string, string> | undefined {
  const tags: Record<string, string> = {};
  const add = (name: string, keys: string[]) => {
    const v = str(a, keys);
    if (v) tags[name] = v;
  };
  add("provider", ["gen_ai.provider.name", "gen_ai.system", "llm.provider", "llm.system"]);
  add("operation", ["gen_ai.operation.name"]);
  add("agent", ["gen_ai.agent.name"]);
  add("service", ["service.name"]);
  for (const [name, key] of Object.entries(opts.tagAttributes ?? {})) {
    const v = a[key];
    if (v != null && v !== "") tags[name] = String(v);
  }
  return Object.keys(tags).length ? tags : undefined;
}

function kindOf(s: FlatSpan, hasUsage: boolean): SpanKind {
  const op = str(s.attrs, ["gen_ai.operation.name"]);
  const oi = str(s.attrs, ["openinference.span.kind"])?.toUpperCase();
  if (op === "execute_tool" || oi === "TOOL" || s.attrs["gen_ai.tool.name"] != null) return "tool";
  if (op === "retrieval" || oi === "RETRIEVER" || oi === "RERANKER") return "retrieval";
  if (hasUsage || oi === "LLM" || oi === "EMBEDDING" || op === "chat" || op === "text_completion" || op === "generate_content" || op === "embeddings")
    return "llm";
  if (op === "invoke_agent" || op === "create_agent" || op === "invoke_workflow" || oi === "AGENT" || oi === "CHAIN") return "agent";
  return "other";
}

/**
 * Usage records from OpenTelemetry spans: the GenAI semantic conventions
 * (`gen_ai.usage.*`, including the older `prompt_tokens` names) and OpenInference
 * (`llm.token_count.*`). Spans without token counts are skipped.
 *
 * ```ts
 * const records = fromOtelSpans(otlpJson);
 * <UsageDashboard data={records} pricing={pricing} />
 * ```
 */
export function fromOtelSpans(input: OtelInput, opts: OtelOptions = {}): UsageRecord[] {
  const out: UsageRecord[] = [];
  for (const s of flatten(input)) {
    if (opts.traceId && s.traceId !== opts.traceId) continue;
    const usage = usageOf(s.attrs, opts);
    if (!usage) continue;
    const ttft = num(s.attrs["gen_ai.response.time_to_first_chunk"]);
    const cost = first(s.attrs, K.cost);
    const rec: UsageRecord = {
      timestamp: s.start,
      model: str(s.attrs, K.model) ?? "unknown",
      usage,
      latencyMs: Math.max(0, s.end - s.start),
      status: statusOf(s),
    };
    if (cost != null) rec.cost = cost;
    if (ttft != null) rec.ttftMs = ttft * 1000;
    const tags = tagsOf(s.attrs, opts);
    if (tags) rec.tags = tags;
    out.push(rec);
  }
  return out.sort((a, b) => Number(a.timestamp) - Number(b.timestamp));
}

/**
 * Every span of a trace (LLM calls, tool calls, agents, retrieval…) ready for
 * `TraceWaterfall`. Pass `traceId` when the input holds more than one trace.
 */
export function fromOtelTrace(input: OtelInput, opts: OtelOptions = {}): TraceSpan[] {
  const spans = flatten(input).filter((s) => !opts.traceId || s.traceId === opts.traceId);
  return spans.map((s) => {
    const usage = usageOf(s.attrs, opts);
    const kind = kindOf(s, !!usage);
    const tool = str(s.attrs, ["gen_ai.tool.name", "tool.name"]);
    const span: TraceSpan = {
      id: s.spanId,
      parentId: s.parentSpanId || undefined,
      name: kind === "tool" && tool && !s.name.includes(tool) ? `${s.name} ${tool}` : s.name,
      kind,
      start: s.start,
      end: s.end,
      status: statusOf(s),
    };
    const model = str(s.attrs, K.model);
    if (model) span.model = model;
    if (usage) span.usage = usage;
    const cost = first(s.attrs, K.cost);
    if (cost != null) span.cost = cost;
    const ttft = num(s.attrs["gen_ai.response.time_to_first_chunk"]);
    if (ttft != null) span.ttftMs = ttft * 1000;
    const tags = tagsOf(s.attrs, opts);
    if (tags) span.tags = tags;
    return span;
  });
}
