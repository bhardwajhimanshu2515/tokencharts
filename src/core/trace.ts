import { toDate } from "./aggregate";
import { recordCost } from "./cost";
import { addUsage, emptyUsage, totalTokens } from "./normalize";
import type { CallStatus, PricingTable, TokenUsage, UsageRecord } from "./types";

export type SpanKind = "llm" | "tool" | "agent" | "retrieval" | "other";

/** One step of an agent run: an LLM call, a tool call, a sub-agent… */
export interface TraceSpan {
  id: string;
  /** Id of the span that started this one. Omit for the root. */
  parentId?: string;
  name: string;
  /** Default: `"llm"` when the span has `usage`, otherwise `"other"`. */
  kind?: SpanKind;
  start: Date | string | number;
  end: Date | string | number;
  model?: string;
  usage?: TokenUsage;
  /** Cost of this span alone; computed from pricing when omitted. */
  cost?: number;
  status?: CallStatus;
  /** Time to first token (LLM spans). */
  ttftMs?: number;
  tags?: Record<string, string>;
}

export interface TraceRow {
  span: TraceSpan;
  kind: SpanKind;
  depth: number;
  /** Milliseconds from the start of the trace. */
  offsetMs: number;
  durationMs: number;
  /** This span alone. */
  cost: number;
  tokens: number;
  /** This span plus everything under it. */
  totalCost: number;
  totalTokens: number;
  children: number;
}

export interface TraceLayout {
  rows: TraceRow[];
  start: Date;
  durationMs: number;
  cost: number;
  tokens: number;
  usage: TokenUsage;
  llmCalls: number;
  toolCalls: number;
  errors: number;
}

export function spanKind(s: TraceSpan): SpanKind {
  return s.kind ?? (s.usage ? "llm" : "other");
}

/**
 * Turn a flat list of spans into display rows: depth-first by start time, with
 * each span's own cost and the cost of its whole subtree. Spans whose parent is
 * missing become roots, so partial traces still render.
 */
export function layoutTrace(spans: TraceSpan[], pricing?: PricingTable): TraceLayout {
  const ids = new Set(spans.map((s) => s.id));
  const kids = new Map<string | undefined, TraceSpan[]>();
  for (const s of spans) {
    const p = s.parentId && ids.has(s.parentId) && s.parentId !== s.id ? s.parentId : undefined;
    const list = kids.get(p) ?? [];
    list.push(s);
    kids.set(p, list);
  }
  const t = (d: Date | string | number) => toDate(d).getTime();
  for (const list of kids.values()) list.sort((a, b) => t(a.start) - t(b.start));
  const t0 = spans.length ? Math.min(...spans.map((s) => t(s.start))) : 0;
  const t1 = spans.length ? Math.max(...spans.map((s) => t(s.end))) : 0;

  const selfCost = (s: TraceSpan) =>
    typeof s.cost === "number" ? s.cost : s.usage && s.model ? recordCost({ timestamp: s.start, model: s.model, usage: s.usage }, pricing) : 0;

  const rows: TraceRow[] = [];
  const seen = new Set<string>();
  const visit = (s: TraceSpan, depth: number): TraceRow => {
    seen.add(s.id);
    const row: TraceRow = {
      span: s,
      kind: spanKind(s),
      depth,
      offsetMs: t(s.start) - t0,
      durationMs: Math.max(0, t(s.end) - t(s.start)),
      cost: selfCost(s),
      tokens: s.usage ? totalTokens(s.usage) : 0,
      totalCost: 0,
      totalTokens: 0,
      children: 0,
    };
    row.totalCost = row.cost;
    row.totalTokens = row.tokens;
    rows.push(row);
    for (const c of kids.get(s.id) ?? []) {
      if (seen.has(c.id)) continue; // guard against cycles
      const child = visit(c, depth + 1);
      row.totalCost += child.totalCost;
      row.totalTokens += child.totalTokens;
      row.children++;
    }
    return row;
  };
  for (const root of kids.get(undefined) ?? []) visit(root, 0);
  // anything left is part of a cycle: show it at the top level
  for (const s of spans) if (!seen.has(s.id)) visit(s, 0);

  let usage = emptyUsage();
  let llmCalls = 0;
  let toolCalls = 0;
  let errors = 0;
  for (const r of rows) {
    if (r.span.usage) usage = addUsage(usage, r.span.usage);
    if (r.kind === "llm") llmCalls++;
    if (r.kind === "tool") toolCalls++;
    if (r.span.status && r.span.status !== "ok") errors++;
  }
  return {
    rows,
    start: new Date(t0),
    durationMs: t1 - t0,
    cost: rows.reduce((a, r) => a + r.cost, 0),
    tokens: totalTokens(usage),
    usage,
    llmCalls,
    toolCalls,
    errors,
  };
}

/** The LLM calls of a trace as usage records, so a run can feed every other chart. */
export function traceToRecords(spans: TraceSpan[]): UsageRecord[] {
  return spans
    .filter((s) => s.usage)
    .map((s) => ({
      timestamp: s.start,
      model: s.model ?? "unknown",
      usage: s.usage!,
      cost: s.cost,
      latencyMs: Math.max(0, toDate(s.end).getTime() - toDate(s.start).getTime()),
      ttftMs: s.ttftMs,
      status: s.status,
      tags: { ...s.tags, span: s.name },
    }));
}
