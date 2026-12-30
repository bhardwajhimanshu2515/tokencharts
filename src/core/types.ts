/**
 * A provider-neutral token count with **non-overlapping** parts.
 * Add them all up to get the total tokens billed for a call.
 *
 * - `input`        – fresh (uncached) input / prompt tokens
 * - `cachedInput`  – input tokens read from the prompt cache (usually billed at a discount)
 * - `cacheWrite`   – input tokens written to the prompt cache (Anthropic, Bedrock, AI SDK)
 * - `output`       – visible output / completion tokens, **excluding** reasoning
 * - `reasoning`    – hidden reasoning / thinking tokens (billed as output by most providers)
 */
export interface TokenUsage {
  input: number;
  cachedInput: number;
  cacheWrite: number;
  output: number;
  reasoning: number;
}

export type TokenKind = keyof TokenUsage;

export const TOKEN_KINDS: readonly TokenKind[] = [
  "input",
  "cachedInput",
  "cacheWrite",
  "output",
  "reasoning",
] as const;

/**
 * Prices in your currency per **1 million tokens**.
 * Only `input` and `output` are required; the rest fall back sensibly:
 * `cachedInput` → `input`, `cacheWrite` → `input`, `reasoning` → `output`.
 */
export interface ModelPricing {
  input: number;
  output: number;
  cachedInput?: number;
  cacheWrite?: number;
  reasoning?: number;
}

/** Map of model id → pricing. Use `"*"` as a catch-all fallback. */
export type PricingTable = Record<string, ModelPricing>;

/** One LLM call (or a pre-aggregated bucket of calls). */
export interface UsageRecord {
  /** When the call happened. Date, ISO string, or epoch milliseconds. */
  timestamp: Date | string | number;
  model: string;
  usage: TokenUsage;
  /** Cost of the call. If omitted, charts compute it from a pricing table. */
  cost?: number;
  /** Total latency in milliseconds. */
  latencyMs?: number;
  /** Time to first token in milliseconds (streaming). */
  ttftMs?: number;
  /** Number of requests this record represents (default 1). */
  requests?: number;
  /** Anything you group by: user, team, feature, api key, provider… */
  tags?: Record<string, string>;
  /**
   * How the call ended. Anything other than `"ok"` counts as wasted spend:
   * `"error"` (failed but billed), `"cancelled"` (user or client aborted),
   * `"truncated"` (stopped at the max-token limit). Default `"ok"`.
   */
  status?: CallStatus;
  /** Attempt number when calls are retried: 1 = first try, 2+ = retry. Default 1. */
  attempt?: number;
}

export type CallStatus = "ok" | "error" | "cancelled" | "truncated";

export interface CostBreakdown {
  input: number;
  cachedInput: number;
  cacheWrite: number;
  output: number;
  reasoning: number;
  total: number;
}
