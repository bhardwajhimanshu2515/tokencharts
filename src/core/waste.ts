import { recordCost } from "./cost";
import { totalTokens } from "./normalize";
import type { CallStatus, PricingTable, UsageRecord } from "./types";

export type WasteReason = Exclude<CallStatus, "ok">;
export const WASTE_REASONS: readonly WasteReason[] = ["error", "cancelled", "truncated"] as const;

/** Why a call's spend counts as wasted, or undefined if it doesn't. */
export function wasteReason(r: UsageRecord): WasteReason | undefined {
  return r.status && r.status !== "ok" ? r.status : undefined;
}

export interface WasteBucket {
  cost: number;
  tokens: number;
  requests: number;
}

export interface WasteSummary {
  totalCost: number;
  wastedCost: number;
  /** wastedCost / totalCost, 0–1. */
  wasteRate: number;
  wastedTokens: number;
  wastedRequests: number;
  byReason: Record<WasteReason, WasteBucket>;
  /** Calls with `attempt > 1`: the extra spend caused by retrying. */
  retries: WasteBucket;
}

const emptyBucket = (): WasteBucket => ({ cost: 0, tokens: 0, requests: 0 });

/**
 * Spend on calls that produced nothing useful: errors that were still billed,
 * cancelled streams and replies cut off at the token limit. Retries are
 * reported separately.
 */
export function wasteSummary(records: UsageRecord[], pricing?: PricingTable): WasteSummary {
  const byReason = { error: emptyBucket(), cancelled: emptyBucket(), truncated: emptyBucket() };
  const retries = emptyBucket();
  let totalCost = 0;
  for (const r of records) {
    const cost = recordCost(r, pricing);
    const tokens = totalTokens(r.usage);
    const n = r.requests ?? 1;
    totalCost += cost;
    const why = wasteReason(r);
    if (why) {
      byReason[why].cost += cost;
      byReason[why].tokens += tokens;
      byReason[why].requests += n;
    }
    if ((r.attempt ?? 1) > 1) {
      retries.cost += cost;
      retries.tokens += tokens;
      retries.requests += n;
    }
  }
  const sum = (k: keyof WasteBucket) => WASTE_REASONS.reduce((a, w) => a + byReason[w][k], 0);
  const wastedCost = sum("cost");
  return {
    totalCost,
    wastedCost,
    wasteRate: totalCost ? wastedCost / totalCost : 0,
    wastedTokens: sum("tokens"),
    wastedRequests: sum("requests"),
    byReason,
    retries,
  };
}

/**
 * Generation speed of one call in tokens per second: output + reasoning tokens
 * over the time after the first token (`latencyMs − ttftMs`). NaN when timing is
 * missing or the call is a pre-aggregated bucket.
 */
export function throughput(r: UsageRecord): number {
  if ((r.requests ?? 1) !== 1 || typeof r.latencyMs !== "number") return NaN;
  const genMs = r.latencyMs - (r.ttftMs ?? 0);
  const tokens = r.usage.output + r.usage.reasoning;
  return genMs > 0 && tokens > 0 ? tokens / (genMs / 1000) : NaN;
}
