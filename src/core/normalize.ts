import type { TokenUsage } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

const n = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const has = (o: Any, k: string): boolean => o != null && typeof o === "object" && k in o;
const nonNeg = (v: number) => (v < 0 ? 0 : v);

export const emptyUsage = (): TokenUsage => ({
  input: 0,
  cachedInput: 0,
  cacheWrite: 0,
  output: 0,
  reasoning: 0,
});

export type UsageFormat =
  | "openai-chat"
  | "openai-responses"
  | "anthropic"
  | "gemini"
  | "ai-sdk"
  | "bedrock"
  | "tokencharts"
  | "unknown";

/**
 * Detect which provider shape a raw `usage` object has.
 */
export function detectUsageFormat(raw: unknown): UsageFormat {
  const u = raw as Any;
  if (u == null || typeof u !== "object") return "unknown";
  if (has(u, "cachedInput") || has(u, "cacheWrite")) return "tokencharts";
  if (has(u, "promptTokenCount") || has(u, "candidatesTokenCount")) return "gemini";
  if (has(u, "prompt_tokens") || has(u, "completion_tokens")) return "openai-chat";
  if (has(u, "cache_creation_input_tokens") || has(u, "cache_read_input_tokens")) return "anthropic";
  if (has(u, "input_tokens_details") || has(u, "output_tokens_details")) return "openai-responses";
  if (has(u, "input_tokens") && has(u, "output_tokens")) return "anthropic";
  if (has(u, "inputTokens") && (has(u, "cacheReadInputTokens") || has(u, "cacheWriteInputTokens")))
    return "bedrock";
  if (has(u, "inputTokens") || has(u, "outputTokens")) return "ai-sdk";
  return "unknown";
}

/**
 * Turn any provider's `usage` object into a {@link TokenUsage} with non-overlapping parts.
 *
 * Supported shapes:
 * - OpenAI Chat Completions (`prompt_tokens`, `completion_tokens`, `*_details`)
 * - OpenAI Responses API (`input_tokens`, `input_tokens_details.cached_tokens`, `output_tokens_details.reasoning_tokens`)
 * - Anthropic Messages (`input_tokens`, `cache_read_input_tokens`, `cache_creation_input_tokens`, `output_tokens`)
 * - Google Gemini (`promptTokenCount`, `cachedContentTokenCount`, `candidatesTokenCount`, `thoughtsTokenCount`)
 * - Vercel AI SDK `LanguageModelUsage` (v5 flat and v6+ `inputTokenDetails` / `outputTokenDetails`)
 * - AWS Bedrock Converse (`inputTokens`, `outputTokens`, `cacheReadInputTokens`, `cacheWriteInputTokens`)
 * - an existing {@link TokenUsage} (returned as a copy)
 */
export function normalizeUsage(raw: unknown, format: UsageFormat = detectUsageFormat(raw)): TokenUsage {
  const u = (raw ?? {}) as Any;
  switch (format) {
    case "tokencharts":
      return {
        input: n(u.input),
        cachedInput: n(u.cachedInput),
        cacheWrite: n(u.cacheWrite),
        output: n(u.output),
        reasoning: n(u.reasoning),
      };

    case "openai-chat": {
      // prompt_tokens INCLUDES cached tokens; completion_tokens INCLUDES reasoning tokens.
      const cached = n(u.prompt_tokens_details?.cached_tokens);
      const reasoning = n(u.completion_tokens_details?.reasoning_tokens);
      return {
        input: nonNeg(n(u.prompt_tokens) - cached),
        cachedInput: cached,
        cacheWrite: 0,
        output: nonNeg(n(u.completion_tokens) - reasoning),
        reasoning,
      };
    }

    case "openai-responses": {
      const cached = n(u.input_tokens_details?.cached_tokens);
      const reasoning = n(u.output_tokens_details?.reasoning_tokens);
      return {
        input: nonNeg(n(u.input_tokens) - cached),
        cachedInput: cached,
        cacheWrite: 0,
        output: nonNeg(n(u.output_tokens) - reasoning),
        reasoning,
      };
    }

    case "anthropic":
      // input_tokens EXCLUDES cache reads and cache writes. Thinking is billed inside output_tokens.
      return {
        input: n(u.input_tokens),
        cachedInput: n(u.cache_read_input_tokens),
        cacheWrite: n(u.cache_creation_input_tokens),
        output: n(u.output_tokens),
        reasoning: 0,
      };

    case "gemini": {
      // promptTokenCount INCLUDES cachedContentTokenCount; thoughts are reported separately.
      const cached = n(u.cachedContentTokenCount);
      return {
        input: nonNeg(n(u.promptTokenCount) + n(u.toolUsePromptTokenCount) - cached),
        cachedInput: cached,
        cacheWrite: 0,
        output: n(u.candidatesTokenCount),
        reasoning: n(u.thoughtsTokenCount),
      };
    }

    case "bedrock":
      // Converse API: inputTokens EXCLUDES cache reads/writes.
      return {
        input: n(u.inputTokens),
        cachedInput: n(u.cacheReadInputTokens),
        cacheWrite: n(u.cacheWriteInputTokens),
        output: n(u.outputTokens),
        reasoning: 0,
      };

    case "ai-sdk": {
      // inputTokens / outputTokens are totals; details are subsets.
      const inD = u.inputTokenDetails ?? {};
      const outD = u.outputTokenDetails ?? {};
      const cacheRead = has(inD, "cacheReadTokens") ? n(inD.cacheReadTokens) : n(u.cachedInputTokens);
      const cacheWrite = n(inD.cacheWriteTokens);
      const reasoning = has(outD, "reasoningTokens") ? n(outD.reasoningTokens) : n(u.reasoningTokens);
      const input = has(inD, "noCacheTokens")
        ? n(inD.noCacheTokens)
        : nonNeg(n(u.inputTokens) - cacheRead - cacheWrite);
      const output = has(outD, "textTokens") ? n(outD.textTokens) : nonNeg(n(u.outputTokens) - reasoning);
      return { input, cachedInput: cacheRead, cacheWrite, output, reasoning };
    }

    default:
      return emptyUsage();
  }
}

export function totalTokens(u: TokenUsage): number {
  return u.input + u.cachedInput + u.cacheWrite + u.output + u.reasoning;
}

/** All input-side tokens (fresh + cache read + cache write). */
export function inputTotal(u: TokenUsage): number {
  return u.input + u.cachedInput + u.cacheWrite;
}

/** All output-side tokens (visible + reasoning). */
export function outputTotal(u: TokenUsage): number {
  return u.output + u.reasoning;
}

export function addUsage(a: TokenUsage, b: TokenUsage): TokenUsage {
  return {
    input: a.input + b.input,
    cachedInput: a.cachedInput + b.cachedInput,
    cacheWrite: a.cacheWrite + b.cacheWrite,
    output: a.output + b.output,
    reasoning: a.reasoning + b.reasoning,
  };
}

/** Share of input tokens served from cache, 0–1. Returns 0 when there is no input. */
export function cacheHitRate(u: TokenUsage): number {
  const total = inputTotal(u);
  return total === 0 ? 0 : u.cachedInput / total;
}
